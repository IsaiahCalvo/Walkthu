// The walks kept on this computer, as the desktop app's worker answers them (Walkthru's own part).
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const APP = "https://walkthru.kalvoe.com";
const WITHIN = /const within = [\s\S]*?\n\]\);/.exec(readFileSync(new URL("worker.js", import.meta.url), "utf8"))[0];
const DATA = readFileSync(new URL("worker-data.js", import.meta.url), "utf8");

function computer(now = 1_000) {
  const kept = new Map();
  const key = (request) => { const url = new URL(typeof request === "string" ? request : request.url, APP); return url.pathname + url.search; };
  const cache = {
    match: async (request) => kept.get(key(request))?.clone(),
    put: async (request, answer) => void kept.set(key(request), answer),
    delete: async (request) => kept.delete(key(request)),
  };
  const state = { online: true, hang: false, asked: [], told: [], now, answer: () => new Response("{}", { headers: { "content-type": "application/json" } }) };
  const fetch = async (request) => {
    if (!state.online) throw new TypeError("Failed to fetch");
    state.asked.push(key(request));
    return state.hang ? new Promise(() => {}) : state.answer(request);
  };
  const heard = {};
  const self = {
    addEventListener: (name, run) => { heard[name] = run; },
    navigator: { get onLine() { return state.online; } },
    location: { origin: APP },
    clients: { get: async () => ({ postMessage: (message) => state.told.push(message) }) },
  };
  // A wait of seconds is over at once here.
  const hurry = (run) => setTimeout(run, 5);
  vm.runInNewContext(`${WITHIN}\n${DATA}`, { self, caches: { open: async () => cache }, fetch, URL, Response, Headers, Promise, Map, Error, Number, Math, JSON, String, decodeURIComponent, Date: { now: () => state.now }, setTimeout: hurry, clearTimeout });
  const keep = (at, value, keptAt = 1) => kept.set(at, new Response(typeof value === "string" ? value : JSON.stringify(value), { headers: { "content-type": "application/json", "x-kept-at": String(keptAt) } }));
  const ask = async (url, headers = {}) => {
    let answer;
    const work = [];
    heard.fetch({ clientId: "page", request: { method: "GET", mode: "cors", url: new URL(url, APP).href, headers: new Headers(headers) }, respondWith: (promise) => { answer = promise; }, waitUntil: (promise) => work.push(promise) });
    if (!answer) return "not answered";
    const done = await answer;
    await Promise.all(work);
    return done;
  };
  return { state, kept, keep, ask, tell: (type) => heard.message({ data: { type } }) };
}

const details = (level, id = "w1") => `/api/walkthroughs/${id}/details?level=${level}`;
const answerAt = (path) => `/__kept/answer${path}`;

describe("the walks kept on this computer", () => {
  it("shows a kept walk with no internet, and tells the page", async () => {
    const { state, keep, ask } = computer();
    keep(answerAt(details("full")), { details: { id: "w1" } });
    state.online = false;
    expect(await (await ask(details("initial"))).json()).toEqual({ details: { id: "w1" } });
    expect(state.told).toEqual([{ type: "walkthru:kept-shown", walkthroughId: "w1" }]);
    await expect(ask(details("initial", "w2"))).rejects.toThrow();
  });

  it.each([200, 403, 404])("a company's web filter (%i) is no answer: the kept walk shows and stays", async (status) => {
    const { state, kept, keep, ask } = computer();
    const marks = "/api/walkthroughs/w1/annotations/all";
    keep(answerAt(details("full")), { details: { id: "w1" } });
    keep(answerAt(marks), { annotationsByPage: {} });
    state.answer = () => new Response("<h1>Blocked</h1>", { status, headers: { "content-type": "text/html; charset=utf-8" } });
    expect(await (await ask(marks)).json()).toEqual({ annotationsByPage: {} });
    expect(await (await ask(details("full"))).json()).toEqual({ details: { id: "w1" } });
    expect(state.told).toEqual([{ type: "walkthru:kept-shown", walkthroughId: "w1" }]);
    expect(kept.size).toBe(2);
    await expect(ask(details("full", "w2"))).rejects.toThrow();
  });

  it("asks the server first, and keeps a newer answer only of a walk opened here", async () => {
    const { state, kept, keep, ask } = computer();
    state.answer = () => new Response('{"new":true}', { headers: { "content-type": "application/json" } });
    expect(await (await ask(details("initial"))).text()).toBe('{"new":true}');
    expect(kept.size).toBe(0);
    keep("/__kept/walk/w1", {});
    await ask(details("initial"));
    expect(await kept.get(answerAt(details("initial"))).text()).toBe('{"new":true}');
  });

  it("asks the server nothing about a walk it doesn't have yet", async () => {
    const { state, kept, keep, ask } = computer();
    state.answer = () => new Response("{}", { status: 404 });
    keep(answerAt(details("full")), { details: { id: "w1" } });
    keep("/__kept/new/w1", {});
    expect(await (await ask(details("initial"))).json()).toEqual({ details: { id: "w1" } });
    expect((await ask("/api/walkthroughs/w1/annotations/all")).type).toBe("error");
    expect(state.asked).toEqual([]);
    kept.delete("/__kept/new/w1");
    expect((await ask(details("initial"))).status).toBe(404);
  });

  it("stops waiting for a Wi-Fi with no internet, then answers at once for a while", async () => {
    const { state, keep, ask, tell } = computer();
    keep(answerAt(details("full")), { kept: 1 });
    state.hang = true;
    expect(await (await ask(details("initial"))).json()).toEqual({ kept: 1 });
    await ask(details("rest"));
    expect(state.asked).toHaveLength(1);
    state.hang = false;
    tell("walkthru:server-back");
    await ask(details("rest"));
    expect(state.asked).toHaveLength(2);
  });

  it("uses the two halves only when both are newer than the whole", async () => {
    const { state, keep, ask } = computer();
    keep(answerAt(details("full")), "full", 5);
    keep(answerAt(details("initial")), "initial", 9);
    state.online = false;
    expect(await (await ask(details("initial"))).text()).toBe("full");
    keep(answerAt(details("rest")), "rest", 8);
    expect(await (await ask(details("initial"))).text()).toBe("initial");
    expect(await (await ask(details("rest"))).text()).toBe("rest");
    expect(await (await ask(details("full"))).text()).toBe("full");
  });

  it("never answers a refusal from the kept copy", async () => {
    const { state, kept, keep, ask } = computer();
    keep(answerAt(details("full")), { kept: 1 });
    keep(answerAt("/api/workspace"), { kept: 1 });
    state.answer = () => new Response("{}", { status: 403 });
    expect((await ask(details("initial"))).status).toBe(403);
    // The page asks once more before a whole walk goes.
    expect(state.told).toEqual([{ type: "walkthru:gone", walkthroughId: "w1" }]);
    expect(kept.has(answerAt(details("full")))).toBe(true);
    expect((await ask("/api/workspace")).status).toBe(403);
    expect(kept.has(answerAt("/api/workspace"))).toBe(false);
    state.answer = () => new Response("{}", { status: 401 });
    expect((await ask(details("initial"))).status).toBe(401);
    state.answer = () => new Response("bad gateway", { status: 502 });
    expect(await (await ask(details("initial"))).json()).toEqual({ kept: 1 });
  });

  it("finds one page's marks in the whole walk's", async () => {
    const { state, keep, ask } = computer();
    keep(answerAt("/api/walkthroughs/w1/annotations/all"), { annotationsByPage: { "f1:2": [{ id: "a" }] } });
    state.online = false;
    const page = (index) => ask(`/api/walkthroughs/w1/annotations?floorId=f1&pageIndex=${index}`).then((answer) => answer.json());
    expect(await page(2)).toEqual({ annotations: [{ id: "a" }] });
    expect(await page(0)).toEqual({ annotations: [] });
  });

  it("answers a kept file whatever its link's token, whole or in part", async () => {
    const { state, keep, ask, tell } = computer();
    keep(`/__kept/file/${encodeURIComponent("me/w1/plan one.pdf")}`, "0123456789");
    const link = "https://x.supabase.co/storage/v1/object/sign/walkthrough-assets/me/w1/plan%20one.pdf?token=old";
    expect(await (await ask(link)).text()).toBe("0123456789");
    const part = await ask(link.replace("old", "new"), { range: "bytes=2-4" });
    expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 2-4/10", "234"]);
    expect(await (await ask(link, { range: "bytes=-3" })).text()).toBe("789");
    expect((await ask(link, { range: "bytes=20-" })).status).toBe(416);
    expect(await (await ask("https://acc.r2.cloudflarestorage.com/bucket/walkthrough-assets/me/w1/plan%20one.pdf?X-Amz=1")).text()).toBe("0123456789");
    expect(state.asked).toEqual([]);
    tell("walkthru:forget");
    await ask(link.replace("one", "two"));
    expect(state.asked).toHaveLength(1);
  });

  it("leaves everything else to the browser", async () => {
    const { ask } = computer();
    expect(await ask("/api/_page-data/bootstrap")).toBe("not answered");
    expect(await ask("https://other.example/x.pdf")).toBe("not answered");
  });
});
