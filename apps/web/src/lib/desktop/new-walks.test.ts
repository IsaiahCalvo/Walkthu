// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  cancel: vi.fn(async () => ({ ok: true })),
  remove: vi.fn(async (): Promise<{ ok: boolean; reason?: string }> => ({ ok: true })),
  linkProject: vi.fn(async () => {}),
  linkDrive: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/walkthrough-upload-actions", () => ({ cancelFloorAssetUploadAction: server.cancel }));
vi.mock("@/app/actions/walkthrough-management-actions", () => ({ deleteWalkthroughsAction: server.remove }));
vi.mock("@/app/actions/floor-drive-actions", () => ({ linkFloorDriveAction: server.linkDrive }));
vi.mock("@/lib/suite/project-client", () => ({ linkProjectWalk: server.linkProject }));
vi.mock("@/lib/upload-flow", () => ({ readyPlan: vi.fn(), sendNewWalkthrough: vi.fn(), saveNewWalkPages: vi.fn() }));
vi.mock("./server-answers", () => ({ serverAnswers: async () => false, wasSilent: () => false }));

import type { UploadResult } from "@/lib/upload-flow";
import { WALKTHROUGH_DELETE_NOT_ALLOWED } from "@/lib/walkthrough-delete-copy";
import { answerKey, fileKey, newWalkKey, openKept, readKeptJson } from "./kept-store";
import type { KeptWalks } from "./kept-walks";
import { NEW_WALK_REFUSED_EVENT, isNewWalk, listNewWalks, setNewWalks, type NewWalkRefusal } from "./new-walk-list";
import { newWalkStore } from "./new-walk-store";
import { createNewWalks, type NewWalksEnv } from "./new-walks";

const NO_ANSWER: UploadResult = { ok: false, reason: "no answer", code: "network" };
const plan = () => new File(["%PDF-1.7 plan"], "Lobby plan.pdf", { type: "application/pdf" });

let online = true;
const refusals: NewWalkRefusal[] = [];
const onRefused = (event: Event) => void refusals.push((event as CustomEvent<NewWalkRefusal>).detail);

beforeEach(async () => {
  const kept = new Map<string, Response>();
  const at = (key: string) => new URL(key, "https://x.test").href;
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async (key: string) => kept.get(at(key))?.clone(),
      put: async (key: string, value: Response) => void kept.set(at(key), value),
      delete: async (key: string) => kept.delete(at(key)),
    }),
  });
  online = true;
  vi.spyOn(window.navigator, "onLine", "get").mockImplementation(() => online);
  refusals.length = 0;
  window.addEventListener(NEW_WALK_REFUSED_EVENT, onRefused);
  setNewWalks([]);
  for (const walk of await newWalkStore.of("me")) await newWalkStore.remove(walk.id);
});
afterEach(() => {
  window.removeEventListener(NEW_WALK_REFUSED_EVENT, onRefused);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.values(server).forEach((mock) => mock.mockClear());
});

function setUp(given: Partial<NewWalksEnv> = {}) {
  const kept = { adopt: vi.fn(async () => {}), drop: vi.fn(async () => {}) };
  const send = vi.fn<NewWalksEnv["send"]>(async (_plan, options) => ({ ok: true, ...options!.ids! }));
  const env = {
    canOpenKept: () => true,
    ready: async (file: File) => ({ file, preview: { blob: new Blob(["jpeg"]), width: 10, height: 20 } }),
    send,
    ...given,
  };
  const make = () => createNewWalks("me", kept as unknown as KeptWalks, env);
  return { kept, send, make, walks: make() };
}

async function startOffline(walks: ReturnType<typeof createNewWalks>, projectId?: string) {
  online = false;
  const result = await walks.add(plan(), { projectId });
  online = true;
  if (!result.ok) throw new Error(result.reason);
  return result.walkthroughId;
}

describe("a walk started with no internet", () => {
  it("is kept whole, on Home's list, and opens from this computer", async () => {
    const { walks, send, kept } = setUp();
    const id = await startOffline(walks);
    expect(send).not.toHaveBeenCalled();
    expect(listNewWalks().map(({ id: at, name }) => [at, name])).toEqual([[id, "Lobby plan"]]);
    const cache = await openKept();
    const answer = (await readKeptJson(cache, answerKey(`/api/walkthroughs/${id}/details?level=full`))) as {
      details: { floors: { floor_assets: { storage_path: string }[] }[] };
    };
    const [asset] = answer.details.floors[0].floor_assets;
    expect(await (await cache.match(fileKey(asset.storage_path)))!.text()).toBe("%PDF-1.7 plan");
    expect(await cache.match(newWalkKey(id))).toBeTruthy();
    expect(kept.adopt).toHaveBeenCalledWith(id, expect.objectContaining({ [asset.storage_path]: 13 }));
  });

  it("goes to the server once, under the ids it had, then into its project", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks, "project-1");
    expect(await walks.send(id)).toBe(true);
    const [sent, options] = send.mock.calls[0];
    expect([sent.file.name, await sent.file.text(), options!.ids!.walkthroughId]).toEqual(["Lobby plan.pdf", "%PDF-1.7 plan", id]);
    expect(server.linkProject).toHaveBeenCalledWith("project-1", id);
    expect([isNewWalk(id), await walks.waiting()]).toEqual([false, []]);
    expect(await (await openKept()).match(newWalkKey(id))).toBeUndefined();
    expect(await walks.send(id)).toBe(true);
    expect(send).toHaveBeenCalledOnce();
  });

  it("is still there after the app was closed, and sends the same ids each time", async () => {
    const { walks, send, make } = setUp();
    const id = await startOffline(walks);
    send.mockResolvedValueOnce(NO_ANSWER);
    expect(await walks.send(id)).toBe(false);
    setNewWalks([]);
    const next = make();
    await next.start();
    expect(isNewWalk(id)).toBe(true);
    expect(await next.send(id)).toBe(true);
    expect(send.mock.calls[1][1]!.ids).toEqual(send.mock.calls[0][1]!.ids);
  });

  it("only finishes the project part when that got no answer", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks, "project-1");
    server.linkProject.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    server.linkProject.mockRejectedValueOnce(new Error("Try again.", { cause: 503 }));
    expect(await walks.send(id)).toBe(false);
    expect(await walks.send(id)).toBe(false);
    expect([isNewWalk(id), await walks.waiting()]).toEqual([false, [id]]);
    expect(await walks.send(id)).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    expect(server.linkProject).toHaveBeenCalledTimes(3);
    expect(refusals).toEqual([]);
  });

  it("stays here when the server turns it down, and says why once", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks);
    send.mockResolvedValue({ ok: false, reason: "Free accounts hold 3 walks.", code: "server" });
    expect([await walks.send(id), await walks.send(id)]).toEqual([false, false]);
    expect(refusals).toEqual([{ walkthroughId: id, name: "Lobby plan", reason: "Free accounts hold 3 walks." }]);
    expect(isNewWalk(id)).toBe(true);
  });

  it("leaves the list when it was deleted elsewhere after a lost answer", async () => {
    const { walks, send, kept } = setUp();
    const id = await startOffline(walks);
    send.mockResolvedValueOnce({ ok: false, reason: "This document was deleted.", code: "gone" });
    expect(await walks.send(id)).toBe(true);
    expect([isNewWalk(id), await walks.waiting()]).toEqual([false, []]);
    expect(kept.drop).toHaveBeenCalledWith(id);
  });
});

describe("deleting a walk the server may not have", () => {
  it("asks the server nothing when it was never sent", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks);
    await walks.drop(id);
    expect([isNewWalk(id), await walks.waiting()]).toEqual([false, []]);
    expect(await walks.send(id)).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(server.remove).not.toHaveBeenCalled();
  });

  it("tells the server after a send with no answer, until it hears", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks);
    send.mockResolvedValueOnce(NO_ANSWER);
    await walks.send(id);
    await walks.drop(id);
    expect(isNewWalk(id)).toBe(false);
    server.cancel.mockRejectedValueOnce(new Error("off"));
    expect(await walks.send(id)).toBe(false);
    expect(await walks.send(id)).toBe(true);
    expect(server.remove).toHaveBeenCalledWith([id]);
    expect(send).toHaveBeenCalledOnce();
    expect(await walks.waiting()).toEqual([]);
  });

  it("stops asking when the server never got it, and only then", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks);
    send.mockResolvedValueOnce(NO_ANSWER);
    await walks.send(id);
    await walks.drop(id);
    server.remove.mockResolvedValueOnce({ ok: false, reason: "Walkthrough deletion could not be scheduled." });
    expect(await walks.send(id)).toBe(false);
    server.remove.mockResolvedValueOnce({ ok: false, reason: WALKTHROUGH_DELETE_NOT_ALLOWED });
    expect(await walks.send(id)).toBe(true);
    expect(await walks.waiting()).toEqual([]);
  });

  it("deletes it on the server when that happened while it was being sent", async () => {
    const { walks, send } = setUp();
    const id = await startOffline(walks);
    send.mockImplementationOnce(async (_plan, options) => {
      await walks.drop(id);
      return { ok: true, ...options!.ids! };
    });
    expect(await walks.send(id)).toBe(true);
    expect(server.remove).toHaveBeenCalledWith([id]);
    expect(await walks.waiting()).toEqual([]);
  });
});

describe("a new walk with the server there", () => {
  it("is made at once and keeps nothing here", async () => {
    const { walks } = setUp();
    expect(await walks.add(plan())).toMatchObject({ ok: true });
    expect([listNewWalks(), await walks.waiting()]).toEqual([[], []]);
  });

  it("waits here when the connection drops on the way", async () => {
    const { walks, send } = setUp();
    send.mockResolvedValueOnce(NO_ANSWER);
    const result = await walks.add(plan());
    expect(result).toMatchObject({ ok: true, waiting: true });
    expect(await walks.waiting()).toEqual([result.ok && result.walkthroughId]);
  });

  it("goes up at the next start when the app closed on the way, and waits for nobody meanwhile (KAL-1054)", async () => {
    const { walks, send, make } = setUp();
    send.mockReturnValueOnce(new Promise(() => {}));
    void walks.add(plan(), { projectId: "project-1" });
    await vi.waitFor(async () => expect(await newWalkStore.of("me")).toHaveLength(1));
    await walks.start();
    expect([listNewWalks(), await walks.waiting()]).toEqual([[], []]);

    const next = make();
    await next.start();
    const [id] = await next.waiting();
    expect(isNewWalk(id!)).toBe(true);
    expect(await next.send(id!)).toBe(true);
    expect(send.mock.calls[1][1]!.ids).toEqual(send.mock.calls[0][1]!.ids);
    expect(server.linkProject).toHaveBeenCalledWith("project-1", id);
    expect(await next.waiting()).toEqual([]);
  });

  it("is not kept when the server says no", async () => {
    const { walks, send } = setUp();
    send.mockResolvedValueOnce({ ok: false, reason: "Too many.", code: "server" });
    expect(await walks.add(plan())).toMatchObject({ ok: false, reason: "Too many." });
    expect(server.cancel).toHaveBeenCalledOnce();
    expect(await walks.waiting()).toEqual([]);
  });
});
