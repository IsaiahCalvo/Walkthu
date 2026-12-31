// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UploadResult } from "@/lib/upload-flow";

const server = vi.hoisted(() => ({
  send: vi.fn(),
  cancel: vi.fn(async () => ({ ok: true })),
  add: vi.fn(),
  cancelAdded: vi.fn(async () => ({ ok: true })),
  plan: null as string | null,
  linkProject: vi.fn(async () => {}),
  toast: vi.fn(),
}));
vi.mock("@/app/actions/walkthrough-upload-actions", () => ({
  cancelFloorAssetUploadAction: server.cancel,
  cancelExistingFloorAssetUploadAction: server.cancelAdded,
}));
vi.mock("@/utils/supabase/client", () => {
  const row = { select: () => row, eq: () => row, maybeSingle: async () => ({ data: { active_asset_id: server.plan }, error: null }) };
  return { createClient: () => ({ from: () => row }) };
});
vi.mock("@/app/actions/floor-drive-actions", () => ({ linkFloorDriveAction: vi.fn() }));
vi.mock("@/lib/suite/project-client", () => ({ linkProjectWalk: server.linkProject }));
vi.mock("@/lib/server-watch", () => ({ serverReached: () => true, subscribeServerReached: () => () => {} }));
vi.mock("@/vendor/survey-viewer/src/utils/toast.js", () => ({ showToast: server.toast }));
vi.mock("@/lib/upload-flow", () => ({
  readyPlan: async (file: File) => ({ file, preview: null }),
  sendNewWalkthrough: server.send,
  uploadFloorPlanToWalkthrough: server.add,
  saveNewWalkPages: vi.fn(),
}));

import { newWalkStore } from "@/lib/desktop/new-walk-store";
import { setPageAccount } from "./page-account";
import { addPlanToWalk, finishPlansCutShort, sendPlanFromBrowser } from "./plans-cut-short";

// KAL-1054: a page closed while a new plan went up left an empty document.
const plan = () => new File(["%PDF plan"], "Lobby plan.pdf", { type: "application/pdf" });
const kept = () => newWalkStore.of("me", true);
const nextOpen = async (made = vi.fn()) => {
  const stop = finishPlansCutShort("me", made);
  await vi.waitFor(() => expect(server.toast.mock.calls.length + made.mock.calls.length).toBeGreaterThan(0), { timeout: 4000 });
  stop();
  return made;
};

beforeEach(async () => {
  vi.clearAllMocks();
  for (const walk of await kept()) await newWalkStore.remove(walk.id);
});

it("keeps the plan only while it goes up, and the desktop app's list never shows it", async () => {
  let answer = (_: UploadResult) => {};
  server.send.mockReturnValueOnce(new Promise<UploadResult>((resolve) => (answer = resolve)));
  const sent = sendPlanFromBrowser(plan(), "me", { projectId: "p" });
  await vi.waitFor(async () => expect(await kept()).toHaveLength(1));
  expect(await newWalkStore.of("me")).toEqual([]);
  const [walk] = await kept();
  answer({ ok: true, ...walk!.ids });
  expect(await sent).toMatchObject({ ok: true, walkthroughId: walk!.id });
  expect(await kept()).toEqual([]);
});

it("sends a plan left on its way under the same ids, into its project", async () => {
  server.send.mockResolvedValueOnce({ ok: false, reason: "x", code: "network" });
  server.cancel.mockRejectedValueOnce(new Error("the page went"));
  await sendPlanFromBrowser(plan(), "me", { projectId: "p" });
  const [left] = await kept();
  await newWalkStore.change(left!.id, { deleted: false });

  server.send.mockResolvedValueOnce({ ok: true, ...left!.ids });
  const made = await nextOpen();
  const [again, options] = server.send.mock.calls[1]!;
  expect([await again.file.text(), options.ids]).toEqual(["%PDF plan", left!.ids]);
  expect(server.linkProject).toHaveBeenCalledWith("p", left!.id);
  expect(server.toast).toHaveBeenCalledWith("“Lobby plan” has finished uploading.", "success");
  expect(made).toHaveBeenCalledOnce();
  expect(await kept()).toEqual([]);
});

it("takes away what a failed upload left, now or at the next open", async () => {
  server.send.mockResolvedValueOnce({ ok: false, reason: "Too many.", code: "server" });
  expect(await sendPlanFromBrowser(plan(), "me")).toMatchObject({ ok: false, reason: "Too many." });
  expect([server.cancel.mock.calls.length, await kept()]).toEqual([1, []]);

  server.send.mockResolvedValueOnce({ ok: false, reason: "x", code: "network" });
  server.cancel.mockRejectedValueOnce(new Error("no answer"));
  await sendPlanFromBrowser(plan(), "me");
  expect(await kept()).toMatchObject([{ deleted: true }]);
  const stop = finishPlansCutShort("me", vi.fn());
  await vi.waitFor(async () => expect(await kept()).toEqual([]), { timeout: 4000 });
  stop();
  expect([server.send.mock.calls.length, server.cancel.mock.calls.length]).toEqual([2, 3]);
});

describe("a plan added to a walk that is there", () => {
  const add = () => addPlanToWalk({ walkthroughId: "walk", floorName: "Lobby plan", levelIndex: 2, file: plan() });
  /** The page goes while the plan is on its way. */
  const cutShort = async () => {
    server.add.mockReturnValueOnce(new Promise(() => {}));
    void add();
    await vi.waitFor(async () => expect(await kept()).toHaveLength(1));
    const [left] = await kept();
    // This page still holds it; the next one finds it under a name nobody holds.
    await newWalkStore.remove(left!.id);
    await newWalkStore.put({ ...left!, id: "left" });
    return left!;
  };
  beforeEach(() => {
    server.plan = null;
    setPageAccount("me");
  });

  it("goes up again at the next open, once its empty floor is taken away", async () => {
    const left = await cutShort();
    expect(left).toMatchObject({ added: { floorName: "Lobby plan", levelIndex: 2 }, ids: { walkthroughId: "walk" } });
    server.add.mockResolvedValueOnce({ ok: true });
    await nextOpen();
    expect(server.cancelAdded).toHaveBeenCalledWith({ walkthroughId: "walk", floorId: left.ids.floorId, assetId: left.ids.assetId });
    const [again] = server.add.mock.calls[1]!;
    expect([again.walkthroughId, again.floorName, await again.file.text()]).toEqual(["walk", "Lobby plan", "%PDF plan"]);
    expect(again.ids.floorId).not.toBe(left.ids.floorId);
    expect(server.toast).toHaveBeenCalledWith("“Lobby plan” has finished uploading.", "success");
    expect(await kept()).toEqual([]);
  });

  it("is not sent twice when only the answer was lost", async () => {
    await cutShort();
    server.cancelAdded.mockResolvedValueOnce({ ok: false });
    server.plan = "asset";
    const stop = finishPlansCutShort("me", vi.fn());
    await vi.waitFor(async () => expect(await kept()).toEqual([]), { timeout: 4000 });
    stop();
    expect(server.add).toHaveBeenCalledOnce();
    expect(server.toast).not.toHaveBeenCalled();
  });

  it("stays while the server gives no answer, and goes when it says no", async () => {
    await cutShort();
    server.add.mockResolvedValueOnce({ ok: false, reason: "x", code: "network" });
    let stop = finishPlansCutShort("me", vi.fn());
    await vi.waitFor(() => expect(server.add).toHaveBeenCalledTimes(2), { timeout: 4000 });
    stop();
    expect(await kept()).toHaveLength(1);
    server.add.mockResolvedValueOnce({ ok: false, reason: "Walkthrough not found.", code: "server" });
    stop = finishPlansCutShort("me", vi.fn());
    await vi.waitFor(async () => expect(await kept()).toEqual([]), { timeout: 4000 });
    stop();
    expect(server.toast).toHaveBeenCalledWith("“Lobby plan.pdf”: Walkthrough not found.", "error");
  });

  it("leaves nothing after a failure the person was told of", async () => {
    server.add.mockResolvedValueOnce({ ok: false, reason: "x", code: "network" });
    expect(await add()).toMatchObject({ ok: false });
    expect(server.cancelAdded).toHaveBeenCalledOnce();
    expect(await kept()).toEqual([]);
  });
});
