// The web screens and the sign-in server, played by one small program, so the
// phone app can be tested on a GitHub Mac with no real account, no token and
// no live database (.github/workflows/ios-sim.yml).
//
// 4173: what the phone app talks to. Every page is test-page.html; the
//       sign-in and database addresses answer just enough for the app to
//       start signed in with one walk (stand-in-walk.mjs).
//       With WEB_DIST set (the built web app), /try and /auth are the real web app, with
//       measure.js in it, for the checks only an iPhone's Safari can answer.
//       What it measures lands in MEASURE_LOG, one JSON line each.
// 4174: the flows' switches (flows/switch.js): end the web view's process,
//       take the pages down and bring them back, make the phone look offline,
//       check what measure.js found, and read the recording the app kept.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { USER_ID, WALK_ID, fileFor, rowsFor } from "./stand-in-walk.mjs";

const PAGE_PORT = 4173;
const SWITCH_PORT = 4174;
const SECURE_PORT = 4175;
const LOG = process.env.STAND_IN_LOG || "/tmp/stand-in.log";
const page = readFileSync(new URL("./test-page.html", import.meta.url), "utf8");
const WEB_DIST = process.env.WEB_DIST;
const MEASURE_LOG = process.env.MEASURE_LOG || "/tmp/measure.jsonl";
// PAGE_SCRIPTS: Survey's scripts for the finger checks, with a colon between them
// (.github/ios-sim/fingers/page.js for the pinch, tools/wire.js for the every-tool walk).
const measure = [new URL("./measure.js", import.meta.url), ...(process.env.PAGE_SCRIPTS?.split(":") ?? [])].map((file) => readFileSync(file, "utf8")).join("\n");
const TYPES = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".mjs": "text/javascript",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};
const log = (line) => appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);

const USER = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "ios-sim@example.com",
  app_metadata: { provider: "email" },
  user_metadata: { full_name: "Sim Tester" },
  created_at: "2026-01-01T00:00:00Z",
};
/** "two-step": the next sign-in also wants a code (KAL-1086). Any six numbers but 000000 are right, and end it. */
let twoStep = false;
const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function session() {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: `${part({ alg: "none", typ: "JWT" })}.${part({ sub: USER.id, role: "authenticated", exp })}.stand-in`,
    refresh_token: `stand-in-${exp}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    user: twoStep ? { ...USER, factors: [{ id: "stand-in-app", factor_type: "totp", status: "verified" }] } : USER,
  };
}

// The real web app, for /try. True when it answered.
function answerWeb(req, res, pathname) {
  const send = (type, body) => {
    res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
    return true;
  };
  if (pathname === "/try" || pathname === "/auth") {
    const html = readFileSync(path.join(WEB_DIST, "index.html"), "utf8");
    const pick = look ? `<script>localStorage.setItem("kalvoe.appearance", "${look}")</script>` : "";
    return send("text/html; charset=utf-8", html.replace("<head>", `<head>${pick}<script src="/measure.js"></script>`));
  }
  if (pathname === "/measure.js") return send("text/javascript", measure);
  const file = path.join(WEB_DIST, path.normalize(decodeURIComponent(pathname)));
  if (!file.startsWith(WEB_DIST) || !existsSync(file) || !statSync(file).isFile()) return false;
  return send(TYPES[path.extname(file)] ?? "application/octet-stream", readFileSync(file));
}

// What the phone has read of the walk, for the page to show the flows.
const kept = new Set();
let loads = 0;
let signedOut = false;
/** Settings > General > Appearance as the walk's "look-…" switches pick it. */
let look = "";
function answer(req, res) {
  const url = new URL(req.url, `http://127.0.0.1:${PAGE_PORT}`);
  log(`${req.method} ${url.pathname}${url.search}`);
  const json = (value, status = 200) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(value));
  };
  if (url.pathname === "/measure") {
    req.setEncoding("utf8");
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => appendFileSync(MEASURE_LOG, `${body}\n`));
    return json({});
  }
  if (WEB_DIST && req.method === "GET" && answerWeb(req, res, url.pathname)) return;
  // Continue with Google: the account page, whose one button goes back to the
  // app with a one-time code, as the real sign-in server does.
  if (url.pathname === "/auth/v1/authorize") {
    const back = new URL(url.searchParams.get("redirect_to") ?? "about:blank");
    back.searchParams.set("code", "stand-in");
    const href = back.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Stand-in Google</title><p style="font:20px sans-serif;padding:40px 20px"><a href="${href}">Use this account</a></p>`);
  }
  if (url.pathname === "/auth/v1/token") {
    signedOut = false;
    return json(session());
  }
  if (url.pathname === "/auth/v1/factors/stand-in-app/challenge") {
    return json({ id: "stand-in-challenge", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
  }
  if (url.pathname === "/auth/v1/factors/stand-in-app/verify") {
    req.setEncoding("utf8");
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      if (JSON.parse(body).code === "000000") return json({ code: 422, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" }, 422);
      twoStep = false;
      return json(session());
    });
    return;
  }
  // The real server forgets a session at its sign-out. A yes here signs the
  // phone back in: the page still holds that session, and asks (KAL-992).
  if (url.pathname === "/auth/v1/logout") signedOut = true;
  if (url.pathname === "/auth/v1/user" && signedOut) {
    return json({ code: 403, error_code: "session_not_found", msg: "Session from session_id claim in JWT does not exist" }, 403);
  }
  if (url.pathname === "/auth/v1/user") return json(USER);
  if (url.pathname.startsWith("/auth/v1/")) return json({});
  if (url.pathname.startsWith("/rest/v1/rpc/")) return json(null);
  if (url.pathname.startsWith("/rest/v1/")) {
    const table = url.pathname.slice("/rest/v1/".length);
    if (req.method !== "GET") return json([]);
    const rows = rowsFor(table, url.searchParams);
    if (url.searchParams.get("walkthrough_id") === `eq.${WALK_ID}` && rows.length) kept.add(table);
    const from = Number(url.searchParams.get("offset") ?? 0);
    const page = rows.slice(from, from + Number(url.searchParams.get("limit") ?? 1000));
    res.setHeader("content-range", `${page.length ? `${from}-${from + page.length - 1}` : "*"}/${rows.length}`);
    return json(req.headers.accept?.includes("vnd.pgrst.object") ? page[0] ?? null : page);
  }
  const signed = "/storage/v1/object/sign/";
  if (url.pathname.startsWith(signed)) {
    if (req.method === "POST") return json({ signedURL: `${url.pathname.slice("/storage/v1".length)}?token=stand-in` });
    const file = fileFor(url.pathname);
    if (file) {
      res.writeHead(200, { "content-type": file.type, "content-length": file.body.length });
      res.once("finish", () => kept.add(file.type === "application/pdf" ? "PDF" : "picture"));
      return res.end(file.body);
    }
  }
  if (url.pathname === "/stand-in-kept") return json([...kept].sort());
  if (url.pathname === "/plan.pdf") {
    res.writeHead(200, { "content-type": "application/pdf" });
    return res.end(fileFor("plan.pdf").body);
  }
  if (url.pathname.startsWith("/storage/") || url.pathname.startsWith("/api/")) return json({});
  // Google's or Microsoft's sign-in: agrees at once and goes back to the app.
  if (url.pathname === "/stand-in-google") {
    res.writeHead(302, { location: `${url.searchParams.get("back")}?linked=google` });
    return res.end();
  }
  if (req.method !== "GET" || /\.\w+$/.test(url.pathname)) {
    res.writeHead(404);
    return res.end();
  }
  loads += 1;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(page.replaceAll("{{LOADS}}", String(loads)).replaceAll("{{WALK}}", WALK_ID));
}

// The shell opens a company's sign-in over https only, so that page has its own
// port with a certificate the workflow makes and the iPhone trusts.
if (process.env.TLS_KEY) {
  https
    .createServer({ key: readFileSync(process.env.TLS_KEY), cert: readFileSync(process.env.TLS_CERT) }, answer)
    .listen(SECURE_PORT, "127.0.0.1");
}

// NetInfo asks clients3.google.com whether the internet is there. This Mac
// sends that address here (/etc/hosts), so "offline" cuts it off at once: the
// real one keeps a connection open that a hosts entry can't cut.
const REACHABLE_HOST = "clients3.google.com";
const sudo = (...args) => execFileSync("sudo", args);
let internet = null;
function internetUp() {
  if (internet || !process.env.TLS_KEY) return;
  internet = https
    .createServer({ key: readFileSync(process.env.TLS_KEY), cert: readFileSync(process.env.TLS_CERT) }, (req, res) => {
      log(`INTERNET ${req.method} ${req.headers.host}${req.url}`);
      res.writeHead(204).end();
    })
    // Every address: macOS lets a plain user open port 443 only that way.
    .listen(443, "0.0.0.0")
    .on("error", (error) => log(`INTERNET failed: ${error.message}`));
}
function internetDown() {
  internet?.close();
  internet?.closeAllConnections();
  internet = null;
}
if (process.env.TLS_KEY) {
  sudo("sh", "-c", `echo '127.0.0.1 ${REACHABLE_HOST}' >> /etc/hosts`);
  sudo("killall", "-HUP", "mDNSResponder");
  internetUp();
}

let pages = null;
function up() {
  if (pages) return;
  pages = http.createServer(answer).listen(PAGE_PORT, "127.0.0.1");
}
function down() {
  pages?.close();
  pages?.closeAllConnections();
  pages = null;
}

// PHONE=android (android-sim.yml): the switches below reach the emulator by adb.
const ANDROID = process.env.PHONE === "android";
const phone = (...args) => execFileSync("adb", ["shell", ...args], { encoding: "utf8" });

const measured = (kind) =>
  existsSync(MEASURE_LOG)
    ? readFileSync(MEASURE_LOG, "utf8").trim().split("\n").map((line, n) => ({ n, ...JSON.parse(line) })).filter((line) => line.kind === kind)
    : [];
const must = (ok, problem) => {
  if (!ok) throw new Error(problem);
};
// The newest recording in the app's folder: what afinfo says of it, and how
// loud it gets (0 to 1), so a Mac with no sound input can't pass for a take.
function lastRecording() {
  if (ANDROID) return lastAndroidRecording();
  const folder = execFileSync("xcrun", ["simctl", "get_app_container", process.env.UDID, "host.exp.Exponent", "data"], { encoding: "utf8" }).trim();
  const file = readdirSync(folder, { recursive: true })
    .filter((name) => name.endsWith(".m4a"))
    .map((name) => path.join(folder, name))
    .sort((a, b) => statSync(a).mtimeMs - statSync(b).mtimeMs)
    .at(-1);
  must(file, "the app kept no .m4a file");
  const info = execFileSync("afinfo", [file], { encoding: "utf8" });
  const wav = path.join(tmpdir(), "stand-in-take.wav");
  execFileSync("afconvert", ["-f", "WAVE", "-d", "LEI16", file, wav]);
  const sound = readFileSync(wav);
  let peak = 0;
  for (let at = sound.indexOf("data") + 8; at + 1 < sound.length; at += 2) peak = Math.max(peak, Math.abs(sound.readInt16LE(at)));
  const [, channels, rate] = info.match(/(\d+) ch,\s+(\d+) Hz/) ?? [];
  const take = {
    seconds: Number(info.match(/estimated duration: ([\d.]+)/)?.[1]),
    rate: Number(rate),
    channels: Number(channels),
    bitsPerSecond: Number(info.match(/bit rate: (\d+)/)?.[1]),
    bytes: statSync(file).size,
    loudest: Math.round((peak / 32768) * 1000) / 1000,
  };
  appendFileSync(MEASURE_LOG, `${JSON.stringify({ kind: "recording", ...take })}\n`);
  log(`RECORDING ${JSON.stringify(take)}\n${info}`);
  return take;
}
// The same off an emulator, whose app folder a rooted adb can read.
function lastAndroidRecording() {
  const name = phone(`find /data/data/${process.env.APP_ID ?? "host.exp.exponent"} -name '*.m4a' -exec ls -t {} + | head -1`).trim();
  must(name, "the app kept no .m4a file");
  const file = path.join(tmpdir(), "stand-in-take.m4a");
  execFileSync("adb", ["pull", name, file]);
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", file], { encoding: "utf8" })).streams[0];
  const take = {
    seconds: Number(probe.duration),
    rate: Number(probe.sample_rate),
    channels: probe.channels,
    bitsPerSecond: Number(probe.bit_rate),
    bytes: statSync(file).size,
  };
  appendFileSync(MEASURE_LOG, `${JSON.stringify({ kind: "recording", ...take })}\n`);
  return take;
}
const SCREEN_OFF_S = 40;
const switches = {
  "two-step": () => { twoStep = true; },
  // A take of ten seconds and a pause of thirty, with the voice settings
  // (recordingSettings.ts) and sound in it.
  "recording-kept"() {
    const take = lastRecording();
    const said = JSON.stringify(take);
    must(take.seconds > 8 && take.seconds < 35, `not a ten-second take, its pause left out: ${said}`);
    must(take.rate === 24_000 && take.channels === 1, `the voice settings were refused: ${said}`);
    must(ANDROID || take.loudest > 0.01, `the take is silent, so this Mac's sound input proves nothing: ${said}`);
  },
  // Longer than the screen was off: Android did not cut the take short.
  "long-take-kept"() {
    const take = lastRecording();
    must(take.seconds > SCREEN_OFF_S, `the take stopped with the screen: ${JSON.stringify(take)}`);
  },
  "screen-off-a-while"() {
    phone(`input keyevent SLEEP; sleep ${SCREEN_OFF_S}; input keyevent WAKEUP; wm dismiss-keyguard`);
  },
  // The box typed in sits above the keyboard, and the app didn't move
  // (SUITE-RULES, "The phone keyboard").
  "field-clear"() {
    const last = measured("field").filter((line) => line.when === 5000).at(-1);
    must(last, "no field was typed in");
    must(last.keyboard > 150, `the keyboard never came up: ${JSON.stringify(last)}`);
    must(last.top >= 0 && last.bottom <= last.keyboardTop, `the keyboard covers the field: ${JSON.stringify(last)}`);
    must(last.pageMoved === 0, `the whole app moved: ${JSON.stringify(last)}`);
    must(!ANDROID || last.pageShrank === 0, `the keyboard made the app shorter: ${JSON.stringify(last)}`);
  },
  // One press on Pan while typing puts the keyboard away and picks Pan.
  "pan-after-typing"() {
    const typed = measured("field").at(-1);
    const next = measured("tap").find((line) => line.n > (typed?.n ?? 0));
    must(next?.label === "Pan", `the press on Pan was lost: ${JSON.stringify([typed, next])}`);
  },
  // Words still being typed as the phone app went away and the phone ended its
  // page: the page that came back has them.
  "words-kept"() {
    const words = measured("words");
    const typed = words.find((line) => line.now.includes("Kept when away"));
    must(typed, `the words never reached the page: ${JSON.stringify(words)}`);
    const again = measured("start").findLast((line) => line.n > typed.n);
    must(again, "the page was never ended");
    const last = words.findLast((line) => line.n > again.n);
    must(last?.now.split("Kept when away").length === 2, `not there once: ${JSON.stringify(words)}`);
  },
  // A PDF opened again shows its page, where it was the first time.
  "same-page-again"() {
    const pages = measured("page").filter((line) => line.ink > 0);
    const last = measured("page").at(-1);
    // A slow Mac can open the page in the app and then in Safari, whose page
    // starts higher: compare the same file's openings.
    // Where it came to rest, not a first look at a page still being laid out.
    const left = measured("tap").findLast((line) => line.label === "Back to documents");
    const before = left ? pages.filter((line) => line.n < left.n) : pages;
    const first = before.findLast((line) => line.file === last?.file) ?? before.at(-1);
    must(first, "page 1 never showed");
    must(last.ink > 0, `the page is blank: ${JSON.stringify(last)}`);
    must(last.top === first.top, `the page moved: ${JSON.stringify([first, last])}`);
    must(Math.abs(last.gap) <= 1, `a bare band above the bottom bar: ${JSON.stringify(last)}`);
  },
  // A finger on the emulator's own glass. A test tool's swipe waits for the slow
  // app between its steps, so its finger rests before it lifts.
  flick() {
    const touch = (y, down) => execFileSync("adb", ["emu", "event", "mouse", "600", String(y), "0", String(down)]);
    touch(1700, 1);
    for (let y = 1640; y >= 1160; y -= 60) touch(y, 1);
    touch(1160, 0);
  },
  // A flick runs on after the finger lifts, and comes to rest.
  "flick-ran-on"() {
    // A slow test phone can hold the finger still before it lifts it, and a
    // finger that rests is no flick (panMomentum.js, releaseGraceMs).
    // A slow phone also hands over a whole flick at once, at the lift: no
    // finger path, but the page ran on.
    const flicks = measured("glide").filter((line) => line.fingerPx > 60 || line.glidePx > 40);
    const last = flicks.findLast((line) => line.heldMs <= 60);
    must(last, `no clean flick was seen: ${JSON.stringify(flicks.map((line) => ({ ...line, path: undefined })))}`);
    // "touched" is the next finger down, after the page had run on.
    must(last.glidePx > 40, `the page didn't run on: ${JSON.stringify({ ...last, path: undefined })}`);
  },
  "end-web-view"() {
    if (ANDROID) {
      const pids = phone("ps -A -o PID,NAME").split("\n").filter((line) => line.includes("sandboxed_process")).map((line) => line.trim().split(/\s+/)[0]);
      if (!pids.length) return log("no web view was running");
      return void phone(`kill -9 ${pids.join(" ")}`);
    }
    try {
      execFileSync("pkill", ["-9", "-f", "com.apple.WebKit.WebContent"]);
    } catch (error) {
      // 1: none was running.
      if (error.status !== 1) throw error;
      log("no web view was running");
    }
  },
  // Android: the app that was in front before Home, as a person goes back to it.
  // Starting Expo Go afresh opens Expo Go's own first page, not the walk.
  "back-to-app"() {
    phone("input keyevent KEYCODE_APP_SWITCH; sleep 2; input keyevent KEYCODE_APP_SWITCH; sleep 2");
    if (!/topResumedActivity=.*(launcher|recents)/i.test(phone("dumpsys activity activities"))) return;
    // Still among the open apps: the one in the middle is the last one used.
    const [, wide, high] = phone("wm size").trim().match(/(\d+)x(\d+)$/);
    phone(`input tap ${wide / 2} ${high / 2}`);
  },
  "look-light": () => void (look = "light"),
  "look-dark": () => void (look = "dark"),
  // Match system on a light phone: the page must turn light with it.
  "look-system"() {
    look = "system";
    if (ANDROID) phone("cmd uimode night no");
  },
  "pages-down": down,
  "pages-up": up,
  offline() {
    down();
    if (ANDROID) return void phone("svc wifi disable; svc data disable");
    internetDown();
  },
  online() {
    up();
    if (ANDROID) return void phone("svc wifi enable; svc data enable; cmd wifi connect-network AndroidWifi open");
    internetUp();
  },
};

http
  .createServer((req, res) => {
    const name = req.url.slice(1);
    let said = "ok";
    try {
      if (!switches[name]) throw new Error("no such switch");
      switches[name]();
    } catch (error) {
      said = `failed: ${error.message}`;
    }
    log(`SWITCH ${name} ${said}`);
    res.writeHead(said === "ok" ? 200 : 500);
    res.end(said);
  })
  .listen(SWITCH_PORT, "127.0.0.1");
up();
log("ready");
