// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let actions: typeof import("./kept-actions");
let events: typeof import("./desktop-app");
let answer: () => Promise<Response>;
const kept = new Map<string, Response>();

beforeEach(async () => {
  vi.useFakeTimers();
  // What was silent a moment ago is remembered: each test starts afresh.
  vi.resetModules();
  answer = async () => new Response(null);
  vi.stubGlobal("fetch", vi.fn(() => answer()));
  kept.clear();
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (key: string) => kept.get(key)?.clone(),
      put: async (key: string, value: Response) => void kept.set(key, value),
    }),
  });
  actions = await import("./kept-actions");
  events = await import("./desktop-app");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A request that gets no answer until it is called off. */
const silent = (signal?: AbortSignal) =>
  new Promise<never>((_, reject) => {
    const off = () => reject(Object.assign(new Error("off"), { isTransportError: true }));
    if (signal?.aborted) off();
    signal?.addEventListener("abort", off);
  });

describe("server actions in the desktop app", () => {
  it("knows what a save changed", () => {
    expect(actions.savedParts("createNodeAction")).toEqual(["details"]);
    expect(actions.savedParts("mutateAnnotationsAction")).toEqual(["marks"]);
    expect(actions.savedParts("deletePageAction")).toEqual(["details", "marks"]);
    for (const name of ["getWalkthroughHomeAction", "createSignedUploadUrlAction", "createTemplateAction", "listCommentsAction"]) {
      expect(actions.savedParts(name), name).toEqual([]);
    }
  });

  it("gives a save no answer while the server doesn't have its walk yet", async () => {
    const list = await import("./new-walk-list");
    list.setNewWalks([{ id: "n1" } as never]);
    const call = vi.fn(async (signal?: AbortSignal) => (signal?.aborted ? silent(signal) : { ok: true }));
    const early = [[{ walkthroughId: "n1" }], ["n1", "Name"], [["n1"]]];
    for (const args of early) {
      await expect(actions.desktopAction("someAction", args, call)).rejects.toMatchObject({ isTransportError: true });
    }
    expect(await actions.desktopAction("registerFloorAssetAction", [{ walkthroughId: "n1" }], call)).toEqual({ ok: true });
    list.setNewWalks([]);
    expect(await actions.desktopAction("someAction", early[0], call)).toEqual({ ok: true });
  });

  it("says a save landed, but not one the server refused", async () => {
    const heard: unknown[] = [];
    const hear = (event: Event) => heard.push((event as CustomEvent).detail);
    window.addEventListener(events.DESKTOP_SAVED_EVENT, hear);
    await actions.desktopAction("createNodeAction", [{ walkthroughId: "w1" }], async () => ({ ok: true }));
    await actions.desktopAction("createNodeAction", [{ walkthroughId: "w2" }], async () => ({ ok: false }));
    window.removeEventListener(events.DESKTOP_SAVED_EVENT, hear);
    expect(heard).toEqual([{ walkthroughId: "w1", parts: ["details"] }]);
  });

  it("lets a slow save go on while the server is there", async () => {
    const save = actions.desktopAction("createNodeAction", [], (signal) =>
      new Promise((resolve, reject) => {
        signal?.addEventListener("abort", () => reject(new Error("called off")));
        window.setTimeout(() => resolve({ ok: true }), 60_000);
      }),
    );
    await vi.advanceTimersByTimeAsync(61_000);
    await expect(save).resolves.toEqual({ ok: true });
  });

  it("calls a save off when the server itself is silent, and the next one at once", async () => {
    answer = async () => { throw new TypeError("Failed to fetch"); };
    const first = actions.desktopAction("createNodeAction", [], silent).catch((error) => error.message);
    await vi.advanceTimersByTimeAsync(4_100);
    expect(await first).toBe("off");
    // No timer runs here: it doesn't wait again.
    await expect(actions.desktopAction("createNodeAction", [], silent)).rejects.toThrow("off");
    // The server is back, so saves go to it again.
    answer = async () => new Response(null);
    await actions.desktopAction("createNodeAction", [], silent).catch(() => {});
    await vi.advanceTimersByTimeAsync(10);
    await expect(actions.desktopAction("createNodeAction", [], async (signal) => signal?.aborted)).resolves.toBe(false);
  });

  it("asks at once when a recording starts: the person is waiting to talk", async () => {
    answer = async () => { throw new TypeError("Failed to fetch"); };
    const start = actions.desktopAction("startWalkthroughRecordingAction", [], silent).catch((error) => error.message);
    await vi.advanceTimersByTimeAsync(10);
    expect(await start).toBe("off");
  });

  it("calls off what is under way when the window closes", async () => {
    const save = actions.desktopAction("createNodeAction", [], silent).catch((error) => error.message);
    actions.callOffActions();
    expect(await save).toBe("off");
  });

  it("plays a kept recording when there is no answer, but not after a refusal", async () => {
    const name = "getSignedReadUrlForRecordingAction";
    const args = [{ recordingId: "r1" }];
    const good = { ok: true, signedReadUrl: "u" };
    await expect(actions.desktopAction(name, args, silent.bind(null, AbortSignal.abort()))).rejects.toThrow("off");
    expect(await actions.desktopAction(name, args, async () => good)).toEqual(good);
    expect(await actions.desktopAction(name, args, silent.bind(null, AbortSignal.abort()))).toEqual(good);
    const hanging = actions.desktopAction(name, args, () => new Promise<never>(() => {}));
    await vi.advanceTimersByTimeAsync(5_100);
    expect(await hanging).toEqual(good);
    expect(await actions.desktopAction(name, args, async () => ({ ok: false }))).toEqual({ ok: false });
    await expect(actions.desktopAction(name, args, async () => { throw new Error("refused"); })).rejects.toThrow("refused");
  });
});
