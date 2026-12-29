// Temporary: finds out why real Safari shows an empty window on GitHub's Mac.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
const OUT = `${process.env.OUT}/why`; mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const driver = spawn("safaridriver", ["-p", "4778"], { stdio: "inherit" });
await wait(2000);
const call = async (method, where, body) => {
  const { value } = await (await fetch(`http://localhost:4778${where}`, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) })).json();
  if (value?.error) throw new Error(`${where}: ${value.error} ${value.message}`);
  return value;
};
const { sessionId } = await call("POST", "/session", { capabilities: { alwaysMatch: { browserName: "safari" } } });
const at = `/session/${sessionId}`;
await call("POST", `${at}/window/rect`, { x: 0, y: 25, width: 1280, height: 900 });
const js = (script, ...args) => call("POST", `${at}/execute/sync`, { script, args });
const later = (script, ...args) => call("POST", `${at}/execute/async`, { script, args });
const shot = async (name) => { writeFileSync(`${OUT}/${name}.png`, Buffer.from(await call("GET", `${at}/screenshot`), "base64")); try { execFileSync("screencapture", ["-x", `${OUT}/${name}-screen.png`]); } catch {} };
const step = async (name, fn) => { try { const said = await fn(); console.log(`== ${name}: ${JSON.stringify(said ?? "")}`); await shot(name); } catch (error) { console.log(`== ${name} FAILED ${error}`); } };
const go = (url) => async () => { await call("POST", `${at}/url`, { url }); await wait(5000); return js("return document.body.innerText.slice(0, 80)"); };
await step("1-plain", go("data:text/html,<h1>Plain words</h1><canvas width=200 height=100 style='background:green'></canvas>"));
await step("2-survey", go("https://survey.kalvoe.com/"));
await step("3-plot", go("https://plot.kalvoe.com/"));
await step("4-terms", go("https://walkthru.kalvoe.com/terms"));
await step("5-walkthru", go("https://walkthru.kalvoe.com/"));
await step("6-cover", () => js(`return [...document.querySelectorAll("*")].filter((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > innerWidth * 0.8 && r.height > innerHeight * 0.8 && (c.position === "fixed" || c.position === "absolute" || c.willChange !== "auto" || c.transform !== "none" || c.mixBlendMode !== "normal" || c.filter !== "none" || c.backdropFilter !== "none"); }).map((e) => { const c = getComputedStyle(e); return [e.tagName, e.id, String(e.className).slice(0, 50), c.position, c.zIndex, c.pointerEvents, c.backgroundColor, c.filter, c.backdropFilter, c.willChange, c.transform].join("|"); })`));
await step("7-red", () => js(`const d = document.createElement("div"); d.style.cssText = "position:fixed;left:50px;top:50px;width:300px;height:200px;background:red;z-index:2147483647"; d.textContent = "RED"; document.body.append(d); return 1`));
await step("8-later", async () => { await wait(4000); });
await step("9-resized", async () => { await call("POST", `${at}/window/rect`, { x: 0, y: 25, width: 1200, height: 860 }); await wait(1500); });
await step("10-no-dialog", () => js(`const b = [...document.querySelectorAll("button")].find((e) => e.innerText === "Continue without an account"); b?.click(); return Boolean(b)`));
await step("11-file", async () => {
  await js(`window.__seen = []; for (const e of document.querySelectorAll("input[type=file]")) e.addEventListener("change", () => { const f = e.files[0]; __seen.push(["change", f?.name, f?.size, f?.type]); f?.arrayBuffer().then((b) => __seen.push(["read", b.byteLength]), (x) => __seen.push(["refused", String(x)])); }, true); addEventListener("error", (e) => __seen.push(["error", e.message])); addEventListener("unhandledrejection", (e) => __seen.push(["rejected", String(e.reason)])); return 1`);
  const all = await call("POST", `${at}/elements`, { using: "css selector", value: "input[type=file]" });
  await call("POST", `${at}/element/${Object.values(all[0])[0]}/value`, { text: new URL("./plan.pdf", import.meta.url).pathname });
  await wait(6000);
  return [all.length, await js("return __seen"), await js("return [location.href, document.body.innerText.slice(-300)]")];
});
await step("12-own-file", () => later(`const done = arguments[arguments.length - 1]; const input = document.querySelector("input[type=file]"); fetch("/get-app.html").then(() => fetch("https://walkthru.kalvoe.com/favicon.ico")).then(async () => { const pdf = Uint8Array.from(atob(arguments0), (c) => c.charCodeAt(0)); const list = new DataTransfer(); list.items.add(new File([pdf], "plan.pdf", { type: "application/pdf" })); input.files = list.files; input.dispatchEvent(new Event("change", { bubbles: true })); setTimeout(() => done([window.__seen, location.href, document.body.innerText.slice(0, 200)]), 8000); }).catch((e) => done(String(e)));`.replace("arguments0", JSON.stringify((await import("node:fs")).readFileSync(new URL("./plan.pdf", import.meta.url)).toString("base64")))));
await call("DELETE", at).catch(() => {}); driver.kill(); process.exit(0);
