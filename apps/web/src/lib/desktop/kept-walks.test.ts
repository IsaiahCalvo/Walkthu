// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { answerKey, fileKey, keepJson, namesPath, openKept, readKeptJson, walkKey } from "./kept-store";
import { createKeptWalks, filesIn, keepOnlyWalksOf, keptBytes, storedFile, type KeptWalksEnv } from "./kept-walks";

const ORIGIN = window.location.origin;
const link = (at: string, token = "t") => `https://x.supabase.co/storage/v1/object/sign/walkthrough-assets/${at}?token=${token}`;

/** The browser's cache, as far as this uses it. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const key = (request: RequestInfo | URL) => {
    const url = new URL(typeof request === "object" && "url" in request ? request.url : String(request), ORIGIN);
    return url.origin + url.pathname + url.search;
  };
  return {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const kept = stores.get(name)!;
      return {
        match: async (request: RequestInfo) => kept.get(key(request))?.clone(),
        put: async (request: RequestInfo, answer: Response) => void kept.set(key(request), answer),
        delete: async (request: RequestInfo) => kept.delete(key(request)),
        keys: async () => [...kept.keys()].map((url) => ({ url })),
      } as unknown as Cache;
    },
    delete: async (name: string) => stores.delete(name),
  };
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

function setUp(given: Partial<KeptWalksEnv> = {}) {
  let now = 1_000;
  const files: Record<string, string> = {};
  const details: Record<string, unknown> = {};
  const names: Record<string, unknown> = {};
  const asked: string[] = [];
  const server = { on: true };
  const fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input), ORIGIN);
    asked.push(url.origin === ORIGIN ? url.pathname + url.search : url.pathname.split("walkthrough-assets/")[1]);
    if (!server.on) throw new TypeError("Failed to fetch");
    const walk = /^\/api\/walkthroughs\/([^/]+)\/details$/.exec(url.pathname)?.[1];
    if (walk) return walk in details ? json({ details: details[walk] }) : json({}, 404);
    const named = /^\/api\/walkthroughs\/([^/]+)\/names$/.exec(url.pathname)?.[1];
    if (named && named in names) return json({ names: names[named] });
    if (url.pathname.endsWith("/annotations/all")) return json({ annotationsByPage: {} });
    const at = storedFile(url.href, ORIGIN);
    if (at && at in files) return new Response(files[at]);
    return json({}, 404);
  }) as typeof globalThis.fetch;
  const kept = createKeptWalks("me", { fetch, now: () => now, ...given });
  const has = async (at: string) => Boolean(await (await openKept()).match(fileKey(at)));
  const open = async (id: string) => {
    now += 1_000;
    await kept.opened(id);
    return kept.keep(id, now);
  };
  return { kept, files, details, names, asked, server, has, open, tick: () => (now += 1_000) };
}

beforeEach(() => vi.stubGlobal("caches", fakeCaches()));

describe("which files a walk has", () => {
  it("knows a stored file by its place, not by its link's token", () => {
    expect(storedFile(link("me/w1/plan%20one.pdf", "a"), ORIGIN)).toBe("me/w1/plan one.pdf");
    expect(storedFile("https://acc.r2.cloudflarestorage.com/walkthrough-assets/me/a.jpg?X-Amz=1", ORIGIN)).toBe("me/a.jpg");
    expect(storedFile("https://evil.example/walkthrough-assets/me/a.jpg", ORIGIN)).toBeNull();
    expect(storedFile("a note about walkthrough-assets/ here", ORIGIN)).toBeNull();
    expect([...filesIn({ a: [{ b: link("1.pdf") }], c: link("2.jpg"), d: "words", e: null }, ORIGIN).keys()]).toEqual(["1.pdf", "2.jpg"]);
  });

  it("counts a file two walks share once", () => {
    const walk = (files: Record<string, number>) => ({ openedAt: 1, files });
    expect(keptBytes({ owner: "me", walks: { a: walk({ plan: 10, x: 1 }), b: walk({ plan: 10 }) } })).toBe(11);
  });
});

describe("keeping opened walks whole", () => {
  it("keeps what is in the walk, its files and its recordings", async () => {
    const recordingLink = vi.fn(async () => link("rec.webm"));
    const { details, files, has, open, kept, asked } = setUp({ recordingLink });
    details.w1 = { id: "w1", plan: link("plan.pdf"), audioRecordings: [{ id: "r1", storage_path: "rec.webm" }] };
    Object.assign(files, { "plan.pdf": "12345", "rec.webm": "123" });
    expect(await open("w1")).toBe(true);
    expect([await has("plan.pdf"), await has("rec.webm")]).toEqual([true, true]);
    expect((await kept.list()).walks.w1.files).toEqual({ "plan.pdf": 5, "rec.webm": 3 });
    expect(await kept.has("w1")).toBe(true);
    // Opened again: newer details, but no file is fetched twice.
    asked.length = 0;
    await open("w1");
    expect(asked.filter((what) => !what.startsWith("/api/"))).toEqual([]);
    expect(recordingLink).toHaveBeenCalledTimes(1);
  });

  it("goes on later where it stopped when the server went away", async () => {
    const { details, files, open, server, has, kept } = setUp();
    details.w1 = { id: "w1", plan: link("plan.pdf") };
    files["plan.pdf"] = "12345";
    server.on = false;
    expect(await open("w1")).toBe(false);
    expect((await kept.list()).walks.w1.behind).toBe(true);
    server.on = true;
    expect(await open("w1")).toBe(true);
    expect(await has("plan.pdf")).toBe(true);
  });

  it("lets go of a file that left the walk, unless another walk has it", async () => {
    const { details, files, open, has } = setUp();
    Object.assign(files, { "a.jpg": "1", "shared.pdf": "2" });
    details.w1 = { id: "w1", links: [link("a.jpg"), link("shared.pdf")] };
    details.w2 = { id: "w2", links: [link("shared.pdf")] };
    await open("w1");
    await open("w2");
    details.w1 = { id: "w1", links: [] };
    await open("w1");
    expect([await has("a.jpg"), await has("shared.pdf")]).toEqual([false, true]);
  });

  it("makes room by letting the walk opened longest ago go, never one with unsent work", async () => {
    const { details, files, open, kept, has } = setUp({ limitBytes: 10, hasUnsent: async (id) => id === "w1" });
    for (const id of ["w1", "w2", "w3"]) {
      details[id] = { id, plan: link(`${id}.pdf`) };
      files[`${id}.pdf`] = "1234";
      await open(id);
    }
    expect(Object.keys((await kept.list()).walks)).toEqual(["w1", "w3"]);
    expect([await has("w1.pdf"), await has("w2.pdf"), await has("w3.pdf")]).toEqual([true, false, true]);
    expect(await kept.has("w2")).toBe(false);
  });

  it("takes everything of a walk that is gone, and only of that one", async () => {
    const { details, open, kept } = setUp();
    details.w1 = { id: "w1" };
    details.w10 = { id: "w10" };
    await open("w1");
    await open("w10");
    expect(await kept.isGone("w1")).toBe(false);
    delete details.w1;
    expect(await kept.isGone("w1")).toBe(true);
    await kept.drop("w1");
    expect([await kept.has("w1"), await kept.has("w10")]).toEqual([false, true]);
    expect(await (await openKept()).match(walkKey("w1"))).toBeUndefined();
  });

  it("does not take no answer, or a kept answer, for the server's", async () => {
    const { kept, server } = setUp();
    server.on = false;
    expect(await kept.isGone("w1")).toBe(false);
    const fromHere = createKeptWalks("me", {
      fetch: (async () => new Response("{}", { headers: { "x-kept-at": "5" } })) as typeof globalThis.fetch,
    });
    expect(await fromHere.refresh("w1", ["marks"])).toBe(false);
  });
});

describe("whose walks these are", () => {
  it("stays for the same account and goes for another one or none", async () => {
    const { details, open } = setUp();
    details.w1 = { id: "w1" };
    const there = async () => Boolean(await readKeptJson(await openKept(), "/__kept/index"));
    await open("w1");
    await keepOnlyWalksOf("me");
    expect(await there()).toBe(true);
    await keepOnlyWalksOf("other");
    expect(await there()).toBe(false);
    await open("w1");
    await keepOnlyWalksOf(null);
    expect(await there()).toBe(false);
  });

  it("keeps an answer where the worker looks for it", async () => {
    const cache = await openKept();
    await keepJson(cache, answerKey("/api/walkthroughs/home"), { a: 1 });
    expect(await readKeptJson(cache, "/__kept/answer/api/walkthroughs/home")).toEqual({ a: 1 });
  });

  it("keeps the names other apps know its things by, also when the server has none to give", async () => {
    const node = (id: string, suiteDeviceId = id) => ({ id, suiteDeviceId });
    const { kept, details, asked, names, open } = setUp();
    details.w1 = { id: "w1", nodes: [node("n1")] };
    expect(await open("w1")).toBe(true);
    expect(await readKeptJson(await openKept(), answerKey(namesPath("w1")))).toBeNull();

    names.w1 = { media: { p1: "job:photo-1" } };
    details.w1 = { id: "w1", nodes: [node("n1"), node("n2", "n1")] };
    asked.length = 0;
    expect(await kept.refresh("w1", ["details"])).toBe(true);
    expect(await kept.keep("w1", 0)).toBe(true);
    // Two Nodes share an id, so the server is asked which was first; once.
    expect(asked.filter((path) => path.includes("/names"))).toEqual(["/api/walkthroughs/w1/names?copies=1"]);
    expect(await readKeptJson(await openKept(), answerKey(namesPath("w1")))).toEqual({ names: names.w1 });
  });
});
