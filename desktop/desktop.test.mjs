import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { afterAll, describe, expect, it } from "vitest";
import { copySite, copySiteWhenStill } from "./copy-site.mjs";
import { makeWorker, siteFiles } from "./make-worker.mjs";
import policy from "./policy.cjs";

const APP = "https://app.example";

describe("the desktop window's size", () => {
  it("is never more than the screen has (KAL-1056)", () => {
    // A full HD laptop at 200%, less its task bar.
    expect(policy.windowSizes({}, { width: 960, height: 492 })).toEqual({ width: 960, height: 492, minWidth: 900, minHeight: 492 });
    expect(policy.windowSizes({}, { width: 1920, height: 1040 })).toEqual({ width: 1440, height: 900, minWidth: 900, minHeight: 600 });
    expect(policy.windowSizes({ width: 1000, height: 700 }, { width: 1920, height: 1040 })).toMatchObject({ width: 1000, height: 700 });
  });
});

describe("what the desktop window may show", () => {
  it("keeps the app, sign-in and payment pages in the window", () => {
    for (const url of [`${APP}/w/1`, "https://accounts.google.com/o/oauth2", "https://login.microsoftonline.com/common", "https://checkout.stripe.com/c/1", "https://cvamwtpsuvxvjdnotbeg.supabase.co/auth/v1/authorize"]) {
      expect(policy.windowMayShow(url, APP), url).toBe(true);
    }
  });
  it("refuses look-alikes, plain http and other projects", () => {
    for (const url of ["https://accounts.google.com.evil.example/", "http://accounts.google.com/", "https://other.supabase.co/", "https://app.example.evil.test/", "file:///etc/passwd", "nonsense"]) {
      expect(policy.windowMayShow(url, APP), url).toBe(false);
    }
  });
  it("sends other links to the browser and refuses what a browser can't open", () => {
    expect(policy.newWindow("https://survey.kalvoe.com/", APP)).toBe("browser");
    expect(policy.newWindow("mailto:a@example.com", APP)).toBe("browser");
    expect(policy.newWindow("about:blank", APP)).toBe("popup");
    expect(policy.newWindow(`blob:${APP}/1`, APP)).toBe("popup");
    expect(policy.newWindow("https://contoso.sharepoint.com/_layouts/15/FilePicker.aspx", APP)).toBe("popup");
    expect(policy.newWindow("blob:https://evil.example/1", APP)).toBe("refuse");
    expect(policy.newWindow("file:///etc/passwd", APP)).toBe("refuse");
    expect(policy.newWindow("smb://server/share", APP)).toBe("refuse");
  });
  it("signs in with a plain browser name", () => {
    const agent = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Plot/1.0.0 Chrome/150.0 Electron/45.1.0 Safari/537.36";
    expect(policy.browserUserAgent(agent, "Plot")).toBe("Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0 Safari/537.36");
  });
  it("finds the bundled file for an address, and never one outside the copy", () => {
    expect(policy.siteFile(`${APP}/`)).toBe("index.html");
    expect(policy.siteFile(`${APP}/w/123?x=1`)).toBe("index.html");
    expect(policy.siteFile(`${APP}/assets/a-1.js`)).toBe("assets/a-1.js");
    expect(policy.siteFile(`${APP}/..%2f..%2fsecret.txt`)).toBe("index.html");
    expect(policy.siteFile(`${APP}/..%5c..%5csecret.txt`)).toBe("index.html");
  });
});

// A worker run against a made-up site and a made-up cache.
const made = [];
afterAll(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
function build(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "desktop-worker-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), text);
  }
  makeWorker(dir);
  return { dir, text: readFileSync(path.join(dir, "desktop-sw.js"), "utf8") };
}
const SITE = { "index.html": "page 1", "_headers": "x", "favicon.svg": "icon", "assets/a-1.js": "a1", "assets/404.html": "gone", ".vite/manifest.json": "{}", "fonts/LICENSE": "words" };

function computer() {
  const stores = new Map();
  const key = (request) => new URL(typeof request === "string" ? request : request.url, APP).pathname;
  const store = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const kept = stores.get(name);
    return { match: async (request) => kept.get(key(request))?.clone(), put: async (request, answer) => void kept.set(key(request), answer.clone()) };
  };
  const caches = {
    open: async (name) => store(name),
    keys: async () => [...stores.keys()],
    delete: async (name) => stores.delete(name),
    match: async (request) => { for (const name of stores.keys()) { const hit = await store(name).match(request); if (hit) return hit; } },
  };
  const state = { online: true, asked: [], serve: {} };
  const fetch = async (request) => {
    const at = key(request);
    if (!state.online) throw new TypeError("Failed to fetch");
    state.asked.push(at);
    if (state.hang) return new Promise(() => {});
    const text = state.serve[at];
    return new Response(text ?? "none", { status: text === undefined ? 404 : 200, headers: { "content-type": at === "/" ? "text/html" : "text/plain" } });
  };
  const start = (text) => {
    const heard = {};
    const self = { addEventListener: (name, run) => { (heard[name] ??= []).push(run); }, navigator: { get onLine() { return state.online; } }, location: { origin: APP }, clients: { claim: async () => {} } };
    vm.runInNewContext(text, { self, caches, fetch, URL, Response, Promise, Set, Error, setTimeout, String, Array });
    const wait = async (name) => { const work = []; for (const run of heard[name]) run({ waitUntil: (promise) => work.push(promise) }); await Promise.all(work); };
    const ask = async (at, more = {}) => {
      let answer;
      const event = { request: { method: "GET", mode: "no-cors", url: APP + at, ...more }, respondWith: (promise) => { answer = promise; } };
      for (const run of heard.fetch) if (answer === undefined) run(event);
      return answer === undefined ? "not answered" : (await answer).text();
    };
    return { install: () => wait("install"), activate: () => wait("activate"), ask };
  };
  return { state, start, stores };
}

describe("the worker that keeps the site on this computer", () => {
  it("lists what a page can ask for, not the host's settings", () => {
    expect(siteFiles(build(SITE).dir)).toEqual(["assets/a-1.js", "favicon.svg", "index.html"]);
  });
  it("leaves out what the app says it never needs", () => {
    expect(siteFiles(build(SITE).dir, [/^favicon/])).toEqual(["assets/a-1.js", "index.html"]);
  });
  it("is the same worker for the same files, and a new one when a file changes", () => {
    expect(build(SITE).text).toBe(build(SITE).text);
    expect(build({ ...SITE, "index.html": "page 2" }).text).not.toBe(build(SITE).text);
  });
  it("answers every page and file with no internet, and leaves server calls alone", async () => {
    const { state, start } = computer();
    state.serve = { "/": "page 1", "/favicon.svg": "icon", "/assets/a-1.js": "a1" };
    const worker = start(build(SITE).text);
    await worker.install();
    await worker.activate();
    state.online = false;
    expect(await worker.ask("/w/123", { mode: "navigate" })).toBe("page 1");
    expect(await worker.ask("/assets/a-1.js")).toBe("a1");
    expect(await worker.ask("/favicon.svg")).toBe("icon");
    expect(await worker.ask("/api/save")).toBe("not answered");
    expect(await worker.ask("/auth/callback", { mode: "navigate" })).toBe("not answered");
    expect(await worker.ask("/w/123", { method: "POST", mode: "navigate" })).toBe("not answered");
  });
  it("waits once for a Wi-Fi with no internet, then opens the rest at once", async () => {
    const { state, start } = computer();
    state.serve = { "/": "page 1", "/favicon.svg": "icon", "/assets/a-1.js": "a1" };
    const worker = start(build(SITE).text);
    await worker.install();
    state.hang = true;
    state.asked = [];
    expect(await worker.ask("/", { mode: "navigate" })).toBe("page 1");
    expect(await worker.ask("/favicon.svg")).toBe("icon");
    expect(state.asked).toEqual(["/"]);
    state.hang = false;
    state.serve = { "/": "page 2", "/favicon.svg": "icon 2" };
    expect(await worker.ask("/", { mode: "navigate" })).toBe("page 2");
    expect(await worker.ask("/favicon.svg")).toBe("icon 2");
  });
  it("shows the newest page when the site answers", async () => {
    const { state, start } = computer();
    state.serve = { "/": "page 1", "/favicon.svg": "icon", "/assets/a-1.js": "a1" };
    const worker = start(build(SITE).text);
    await worker.install();
    state.serve["/"] = "page 2";
    expect(await worker.ask("/", { mode: "navigate" })).toBe("page 2");
  });
  it("downloads only what a new build changed, and drops the old build after", async () => {
    const { state, start, stores } = computer();
    state.serve = { "/": "page 1", "/favicon.svg": "icon", "/assets/a-1.js": "a1", "/assets/b-2.js": "b2" };
    await start(build(SITE).text).install();
    state.asked = [];
    const next = start(build({ ...SITE, "index.html": "page 2", "assets/b-2.js": "b2" }).text);
    await next.install();
    expect(state.asked.sort()).toEqual(["/", "/assets/b-2.js", "/favicon.svg"]);
    expect(stores.size).toBe(2);
    await next.activate();
    expect(stores.size).toBe(1);
  });
  it("keeps the build it has when a new one can't be fetched whole", async () => {
    const { state, start } = computer();
    state.serve = { "/": "page 1", "/favicon.svg": "icon" };
    await expect(start(build(SITE).text).install()).rejects.toThrow("/assets/a-1.js: 404");
  });
});

describe("the copy of the site inside the installer", () => {
  const answering = (dir, broken = {}) => async (url) => {
    const name = new URL(url).pathname;
    if (name in broken) return broken[name]();
    const type = name === "/" || name.endsWith(".html") ? "text/html" : "text/plain";
    return new Response(readFileSync(path.join(dir, name === "/" ? "index.html" : name)), { headers: { "content-type": type } });
  };
  const target = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "desktop-copy-"));
    made.push(dir);
    return path.join(dir, "site");
  };
  it("holds every file of the live build, and its worker", async () => {
    const { dir, text } = build(SITE);
    const copy = target();
    expect(await copySite(APP, copy, answering(dir))).toBe(3);
    expect(readFileSync(path.join(copy, "index.html"), "utf8")).toBe("page 1");
    expect(readFileSync(path.join(copy, "assets/a-1.js"), "utf8")).toBe("a1");
    expect(readFileSync(path.join(copy, "desktop-sw.js"), "utf8")).toBe(text);
  });
  it("stops when a file is missing, is a page, or the site changes under it", async () => {
    const { dir, text } = build(SITE);
    const page = () => new Response("page", { headers: { "content-type": "text/html" } });
    await expect(copySite(APP, target(), answering(dir, { "/assets/a-1.js": page }))).rejects.toThrow("with a page");
    await expect(copySite(APP, target(), answering(dir, { "/favicon.svg": () => new Response("", { status: 404 }) }))).rejects.toThrow("404");
    let asked = 0;
    const moving = () => new Response(asked++ ? `${text}// next build` : text);
    await expect(copySite(APP, target(), answering(dir, { "/desktop-sw.js": moving }))).rejects.toThrow("changed");
  });
  it("starts over when a release lands in the middle, and gives up on a real gap", async () => {
    const { dir } = build(SITE);
    const file = answering(dir);
    const missing = () => new Response("", { status: 404 });
    let waits = 0;
    const wait = async () => { waits += 1; };
    let asked = 0;
    const late = (url, init) => (url.endsWith("/assets/a-1.js") && asked++ < 2 ? missing() : file(url, init));
    const copy = target();
    expect(await copySiteWhenStill(APP, copy, { get: late, wait })).toBe(3);
    expect(readFileSync(path.join(copy, "assets/a-1.js"), "utf8")).toBe("a1");
    expect(waits).toBe(2);
    waits = 0;
    await expect(copySiteWhenStill(APP, target(), { get: answering(dir, { "/favicon.svg": missing }), wait, tries: 3 })).rejects.toThrow("404");
    expect(waits).toBe(2);
  });
});
