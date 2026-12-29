#!/usr/bin/env node
// Uses Walkthru as a person with no account does, on a real Mac or Windows
// machine: opens a drawing, draws, types, undoes, turns the
// page, comes back later, exports and prints. No account, token or database.
//   node use.mjs app <packaged app>   the installed desktop app
//   node use.mjs edge | chrome        that browser, as installed
//   node use.mjs safari               Safari itself, through safaridriver
// Pictures and exported files land in $OUT.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [kind, packaged] = process.argv.slice(2);
const SITE = process.env.SITE ?? "https://walkthru.kalvoe.com";
const OUT = path.resolve(process.env.OUT ?? "real-computer", kind);
mkdirSync(OUT, { recursive: true });
const MAC = process.platform === "darwin";
const WINDOWS = process.platform === "win32";
// Playwright sits where the workflow put it: the folder the run starts from.
const need = createRequire(path.join(process.cwd(), "x.js"));
const PLAN = path.join(HERE, "plan.pdf");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = 0;
const say = (ok, what, more = "") => {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${more ? `: ${more}` : ""}`);
};

/** The whole screen, for what only the system draws: its print window, its menu bar. */
function screen(name) {
  const file = path.join(OUT, `screen-${name}.png`);
  try {
    if (MAC) execFileSync("screencapture", ["-x", file]);
    else if (WINDOWS)
      execFileSync("powershell", ["-NoProfile", "-Command",
        `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${file}')`]);
  } catch (error) {
    console.log(`  no picture of the screen: ${String(error).slice(0, 160)}`);
  }
}

// ---- One set of hands for every program

async function playwrightHands(page, close, reopen) {
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => say(false, "no error in the page", error.message));
  return {
    js: (fn, ...args) => page.evaluate(`(${fn})(...${JSON.stringify(args)})`),
    move: (x, y) => page.mouse.move(x, y, { steps: 4 }),
    drag: async (points) => {
      await page.mouse.move(...points[0]);
      await page.mouse.down();
      // A hand's speed: 6 stops on each stretch, a frame apart.
      let from = points[0];
      for (const point of points.slice(1)) {
        for (let i = 1; i <= 6; i += 1) {
          await page.mouse.move(from[0] + ((point[0] - from[0]) * i) / 6, from[1] + ((point[1] - from[1]) * i) / 6);
          await wait(17);
        }
        from = point;
      }
      await page.mouse.up();
    },
    click: (x, y) => page.mouse.click(x, y),
    key: (chord) => page.keyboard.press(chord),
    type: (text) => page.keyboard.type(text),
    file: (css, file) => page.locator(css).first().setInputFiles(file),
    reload: () => page.reload(),
    shot: (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) }),
    close,
    reopen,
  };
}

const SAVED = mkdtempSync(path.join(os.tmpdir(), "walkthru-saved-"));

async function openApp(profile) {
  const { _electron } = need("playwright");
  const app = await _electron.launch({ executablePath: path.resolve(packaged), args: process.platform === "linux" ? ["--no-sandbox", "--disable-gpu"] : [], env: { ...process.env, KALVOE_DESKTOP_PROFILE: profile, KALVOE_DESKTOP_ORIGIN: SITE } });
  // The system's own Save window can't be answered from here.
  await app.evaluate(({ session }, folder) => {
    session.defaultSession.on("will-download", (_event, item) => item.setSavePath(`${folder}/${item.getFilename()}`));
  }, SAVED);
  const page = await app.firstWindow();
  const hands = await playwrightHands(page, () => app.close(), () => openApp(profile));
  hands.app = app;
  hands.offline = (off) => app.evaluate(({ session }, off) => (off ? session.defaultSession.enableNetworkEmulation({ offline: true }) : session.defaultSession.disableNetworkEmulation()), off);
  return hands;
}

async function openBrowser(channel, profile) {
  const { chromium } = need("playwright");
  const context = await chromium.launchPersistentContext(profile, { ...(channel ? { channel } : {}), headless: process.platform === "linux", viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = context.pages()[0] ?? (await context.newPage());
  page.on("download", (download) => void download.saveAs(path.join(SAVED, download.suggestedFilename())));
  await page.goto(`${SITE}/`);
  return playwrightHands(page, () => context.close(), () => openBrowser(channel, profile));
}

const KEYS = { Meta: "\uE03D", Control: "\uE009", Shift: "\uE008", Alt: "\uE00A", Escape: "\uE00C", Enter: "\uE007", ArrowRight: "\uE014", ArrowLeft: "\uE012", ArrowDown: "\uE015", ArrowUp: "\uE013", Delete: "\uE017", Home: "\uE011", End: "\uE010" };

async function openSafari() {
  const port = 4777;
  const linux = process.platform === "linux";
  const driver = linux ? spawn("WebKitWebDriver", [`--port=${port}`, "--host=127.0.0.1"], { stdio: "inherit" }) : spawn("safaridriver", ["-p", String(port)], { stdio: "inherit" });
  await wait(2000);
  const call = async (method, where, body) => {
    const answer = await fetch(`http://127.0.0.1:${port}${where}`, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const { value } = await answer.json();
    if (value?.error) throw new Error(`${where}: ${value.error} ${value.message}`);
    return value;
  };
  const { sessionId, capabilities } = await call("POST", "/session", { capabilities: { alwaysMatch: linux ? { "webkitgtk:browserOptions": { binary: process.env.MINI_BROWSER, args: ["--automation"] } } : { browserName: "safari" } } });
  console.log(`Safari ${capabilities.browserVersion}`);
  const at = `/session/${sessionId}`;
  await call("POST", `${at}/window/rect`, { x: 0, y: 25, width: 1280, height: 900 }).catch((error) => console.log(String(error)));
  await call("POST", `${at}/url`, { url: `${SITE}/` });
  const act = (type, id, actions) => call("POST", `${at}/actions`, { actions: [{ type, id, ...(type === "pointer" ? { parameters: { pointerType: "mouse" } } : {}), actions }] });
  const to = (x, y, duration = 40) => ({ type: "pointerMove", x: Math.round(x), y: Math.round(y), duration, origin: "viewport" });
  const key = (chord) => {
    const keys = (chord.endsWith("+") ? [...chord.slice(0, -2).split("+"), "+"] : chord.split("+")).map((name) => KEYS[name] ?? name);
    return act("key", "keys", [...keys.map((value) => ({ type: "keyDown", value })), ...keys.reverse().map((value) => ({ type: "keyUp", value }))]);
  };
  return {
    js: (fn, ...args) => call("POST", `${at}/execute/sync`, { script: `return (${fn})(...arguments)`, args }),
    move: (x, y) => act("pointer", "mouse", [to(x, y)]),
    drag: (points) => act("pointer", "mouse", [to(...points[0]), { type: "pointerDown", button: 0 }, ...points.slice(1).flatMap((point, i) => [0.25, 0.5, 0.75, 1].map((part) => to(points[i][0] + (point[0] - points[i][0]) * part, points[i][1] + (point[1] - points[i][1]) * part))), { type: "pointerUp", button: 0 }]),
    click: (x, y) => act("pointer", "mouse", [to(x, y), { type: "pointerDown", button: 0 }, { type: "pointerUp", button: 0 }]),
    key,
    type: async (text) => { for (const letter of text) await act("key", "keys", [{ type: "keyDown", value: letter }, { type: "keyUp", value: letter }]); },
    file: async (css, file) => {
      const [element] = await call("POST", `${at}/elements`, { using: "css selector", value: css });
      await call("POST", `${at}/element/${Object.values(element)[0]}/value`, { text: file });
    },
    reload: () => call("POST", `${at}/refresh`, {}),
    shot: async (name) => writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(await call("GET", `${at}/screenshot`), "base64")),
    // What the page says about itself, for a screen that stays empty.
    why: async (when) => {
      const answer = await call("POST", `${at}/execute/async`, { args: [], script: `
        const done = arguments[arguments.length - 1];
        const said = { state: document.visibilityState, focus: document.hasFocus(), size: [innerWidth, innerHeight], words: document.body.innerText.replace(/\\s+/g, " ").slice(0, 200) };
        const at = document.elementsFromPoint(innerWidth / 2, innerHeight / 2).slice(0, 8);
        said.middle = at.map((e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return [e.tagName, (e.id || e.getAttribute("data-testid") || String(e.className)).slice(0, 60), "opacity " + c.opacity, c.visibility, [r.x, r.y, r.width, r.height].map(Math.round).join()].join(" "); });
        said.moving = document.getAnimations().map((a) => [a.animationName || a.transitionProperty, a.playState, a.currentTime].join(" ")).slice(0, 12);
        let frames = 0; const count = () => { frames += 1; requestAnimationFrame(count); }; requestAnimationFrame(count);
        const scripts = [...document.querySelectorAll("script[type=module][src]")].map((e) => e.src);
        Promise.allSettled(scripts.map((src) => import(src))).then((all) => {
          said.scripts = all.map((one, i) => scripts[i].split("/").pop() + " " + (one.status === "fulfilled" ? "ran" : String(one.reason)));
          setTimeout(() => { said.frames = frames; done(said); }, 1000);
        });` }).catch((error) => String(error));
      console.log(`  ${when}: ${JSON.stringify(answer, null, 1)}`);
    },
    close: async () => { await call("DELETE", at).catch(() => {}); driver.kill(); },
  };
}

// ---- What a person does

const profile = mkdtempSync(path.join(os.tmpdir(), "walkthru-real-"));
const open = () => (kind === "app" ? openApp(profile) : kind === "safari" ? openSafari() : openBrowser(kind === "edge" ? "msedge" : kind === "chrome" ? "chrome" : null, profile));
let h = await open();
const MOD = MAC ? "Meta" : "Control";

const until = async (what, fn, ...args) => {
  for (let i = 0; i < 100; i += 1) {
    if (await h.js(fn, ...args).catch(() => false)) return true;
    await wait(300);
  }
  say(false, what, "waited 30 s");
  await h.shot(`failed-${what.replace(/\W+/g, "-").slice(0, 40)}`);
  return false;
};
const press = async (words) => {
  const spot = await h.js((words) => {
    const all = [...document.querySelectorAll("button, [role=menuitem], [role=menuitemradio], a")].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== "hidden");
    const named = (e) => (e.getAttribute("aria-label") ?? "").trim() || e.innerText.trim().replace(/\n/g, " ");
    const found = all.filter((e) => named(e) === words).pop() ?? all.filter((e) => named(e).startsWith(words)).pop();
    if (!found) return null;
    const r = found.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }, words);
  if (!spot) return say(false, `find “${words}”`);
  await h.click(...spot);
  await wait(500);
};
const marks = () => h.js(() => ({
  marks: [...document.querySelectorAll("[data-annotation-id]")].filter((e) => !e.parentElement.closest("[data-annotation-id]")).length,
  nodes: document.querySelectorAll("[data-pin-id]").length,
  text: [...document.querySelectorAll("[data-annotation-id]")].map((e) => e.textContent).join(" "),
}));
// What the page's own picture holds: a blank one has a single colour.
const painted = () => h.js(() => {
  const page = [...document.querySelectorAll("canvas")].filter((e) => e.getClientRects().length && e.getBoundingClientRect().width > 300)[0];
  if (!page || !page.width) return false;
  const small = document.createElement("canvas");
  small.width = 200; small.height = 130;
  const paint = small.getContext("2d", { willReadFrequently: true });
  paint.drawImage(page, 0, 0, 200, 130);
  const bytes = paint.getImageData(0, 0, 200, 130).data;
  let dark = 0;
  for (let i = 0; i < bytes.length; i += 4) if (bytes[i + 3] > 200 && bytes[i] < 120) dark += 1;
  return dark > 50;
});
const zoom = () => h.js(() => [...document.querySelectorAll("button")].map((e) => /^Zoom (\d+)%$/.exec(e.getAttribute("aria-label") ?? "")?.[1]).find(Boolean));
const pageNumber = () => h.js(() => [...document.querySelectorAll('button[aria-label="Edit page number"]')].map((e) => e.innerText.trim())[0]);
const opened = async (what) => {
  await until(what, () => [...document.querySelectorAll("canvas")].some((e) => e.getBoundingClientRect().width > 300));
  for (let i = 0; i < 40 && !(await painted()); i += 1) await wait(300);
  say(await painted(), what);
};
const files = () => readdirSync(SAVED).filter((name) => name.endsWith(".pdf"));

try {
  console.log(`${os.type()} ${os.release()} ${os.arch()} · ${await h.js(() => navigator.userAgent)}`);
  await until("the first screen", () => /Continue without an account/.test(document.body.innerText));
  await wait(1000);
  await h.shot("1-first-screen");
  screen("1-first-screen");
  if (h.why) await h.why("first screen");
  await press("Continue without an account");
  await h.file('input[type="file"]', PLAN);
  await opened("a drawing opens, and its page is painted");
  if (h.why) await h.why("after the file");
  await wait(1500);
  await h.shot("2-drawing");

  const box = await h.js(() => { const r = [...document.querySelectorAll("canvas")].map((e) => e.getBoundingClientRect()).find((r) => r.width > 300); return [r.x, r.y, r.width, r.height]; });
  const on = (x, y) => [box[0] + box[2] * x, box[1] + box[3] * y];
  await h.key("r"); await h.drag([on(0.2, 0.2), on(0.35, 0.35)]); await wait(400); await h.key("Escape");
  await h.key("p"); await h.drag([on(0.45, 0.2), on(0.5, 0.3), on(0.55, 0.2), on(0.6, 0.3)]); await wait(400); await h.key("Escape");
  await h.key("a"); await h.drag([on(0.7, 0.2), on(0.85, 0.35)]); await wait(400); await h.key("Escape");
  let now = await marks();
  say(now.marks === 3, "rectangle, pen and arrow are drawn", `${now.marks} marks`);
  await h.key("t"); await h.click(...on(0.2, 0.6)); await wait(500); await h.type("Rack 12 by door"); await wait(200); await h.key("Escape"); await wait(500); await h.key("Escape");
  now = await marks();
  say(/Rack 12 by door/.test(now.text), "typed words are on the page", now.text.slice(0, 60));
  // Nodes are kept in the account: with none, the tool says so.
  await h.key("n"); await h.click(...on(0.6, 0.6)); await wait(700);
  say(await h.js(() => /Nodes need an account/.test(document.body.innerText)), "the Node tool says it needs an account");
  await h.shot("3-marks");
  await h.key("Escape"); await wait(300); await h.key("Escape"); await wait(300);

  const full = await marks();
  await h.key(`${MOD}+z`); await wait(700);
  const less = await marks();
  say(less.marks + less.nodes === full.marks + full.nodes - 1, `${MOD}+Z takes back the last step`, `${full.marks}+${full.nodes} to ${less.marks}+${less.nodes}`);
  await h.key(`${MOD}+Shift+z`); await wait(700);
  const again = await marks();
  say(again.marks === full.marks && again.nodes === full.nodes, `${MOD}+Shift+Z brings it back`);

  const before = await zoom();
  await h.key(`${MOD}+=`); await wait(900);
  const after = await zoom();
  say(Number(after) > Number(before), `${MOD}+= zooms the page in, not the whole window`, `${before}% to ${after}%`);
  await h.key(`${MOD}+0`); await wait(900);
  await h.key("ArrowRight"); await wait(1200);
  say((await pageNumber()) === "2", "the arrow key turns the page", await pageNumber());
  await h.key("ArrowLeft"); await wait(1200);

  await press("Share or export");
  await h.shot("4-share-menu");
  await press("Export PDF…");
  await wait(800);
  await press("Export");
  for (let i = 0; i < 40 && !files().length && kind !== "safari"; i += 1) await wait(500);
  await wait(2500);
  if (kind === "safari") {
    const folder = path.join(os.homedir(), "Downloads");
    for (const name of existsSync(folder) ? readdirSync(folder) : []) if (/plan.*\.pdf$/.test(name)) writeFileSync(path.join(SAVED, name), readFileSync(path.join(folder, name)));
  }
  say(files().length === 1, "Export PDF saves a file", files().join(", "));
  await h.shot("5-exported");
  for (const name of files()) writeFileSync(path.join(OUT, name), readFileSync(path.join(SAVED, name)));

  if (h.offline) await h.offline(true);
  if (kind === "safari") await h.reload();
  else { await wait(1500); await h.close(); h = await h.reopen(); if (h.offline) await h.offline(true); await wait(3000); }
  await until("the app opens again", () => document.body.innerText.length > 60);
  await wait(2500);
  await h.shot("6-opened-again");
  if (await h.js(() => /Continue without an account/.test(document.body.innerText))) await press("Continue without an account");
  if (!(await h.js(() => [...document.querySelectorAll("canvas")].some((e) => e.getBoundingClientRect().width > 300)))) await press("Open file");
  await opened("the drawing opens again after a restart");
  await wait(2500);
  now = await marks();
  say(now.marks === full.marks, "every mark is still there", `${now.marks} of ${full.marks}`);
  await h.shot("7-after-restart");
  if (h.offline) await h.offline(false);

  if (h.app) {
    const menu = await h.app.evaluate(({ Menu }) => Menu.getApplicationMenu().items.map((item) => `${item.label}: ${item.submenu.items.map((one) => `${one.label}${one.accelerator ? ` (${one.accelerator})` : ""}`).filter(Boolean).join(", ")}`));
    console.log(menu.map((line) => `  menu ${line}`).join("\n"));
  }
  // Last: the system's print window stays open and takes the keys.
  screen("8-before-print");
  await Promise.race([h.key(`${MOD}+p`).catch(() => {}), wait(4000)]);
  await wait(7000);
  screen("9-print-window");
} catch (error) {
  say(false, "the run got to the end", String(error?.stack ?? error).slice(0, 700));
  await h.shot("failed").catch(() => {});
  screen("failed");
}
console.log(failed ? `${failed} failed` : "ALL PASS");
await Promise.race([h.close().catch(() => {}), wait(5000)]);
process.exit(failed ? 1 : 0);
