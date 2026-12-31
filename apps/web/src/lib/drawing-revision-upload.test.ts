// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { start, finish, cancel, put } = vi.hoisted(() => ({ start: vi.fn(), finish: vi.fn(), cancel: vi.fn(), put: vi.fn() }));
vi.mock("@/app/actions/drawing-revision-actions", () => ({
  startDrawingRevisionAction: start, finishDrawingRevisionAction: finish, cancelDrawingRevisionAction: cancel,
}));
vi.mock("./upload-flow", () => ({ putSignedUploads: put, sniffSvgPrefix: async () => false }));
vi.mock("./plain-picture-plan", () => ({ plainPicturePlan: async (file: File) => ({ file }) }));
vi.mock("./pdf-page-rasters-background", () => ({ savePdfPageRastersInBackground: vi.fn() }));

import { uploadDrawingRevision } from "./drawing-revision-upload";

const KEY = "walkthru.revision-on-its-way.v1:floor";
const go = () => uploadDrawingRevision({ walkthroughId: "walk", floorId: "floor", file: new File(["x"], "plan.png", { type: "image/png" }) });

describe("uploadDrawingRevision", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    start.mockResolvedValue({ ok: true, assetId: "new", uploadUrl: "/up" });
    finish.mockResolvedValue({ ok: true, version: 2 });
    cancel.mockResolvedValue({ ok: true });
  });

  it("calls off the one that a closed page left before it starts the next", async () => {
    localStorage.setItem(KEY, "cut");
    expect(await go()).toEqual({ ok: true, version: 2 });
    expect(cancel).toHaveBeenCalledWith({ walkthroughId: "walk", floorId: "floor", assetId: "cut" });
    expect(cancel.mock.invocationCallOrder[0]!).toBeLessThan(start.mock.invocationCallOrder[0]!);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("remembers the one on its way, and lets only one go up at a time", async () => {
    let up: () => void = () => {};
    put.mockReturnValue(new Promise<void>((resolve) => { up = resolve; }));
    const first = go();
    await vi.waitFor(() => expect(put).toHaveBeenCalled());
    expect(localStorage.getItem(KEY)).toBe("new");
    expect(await go()).toMatchObject({ ok: false, reason: expect.stringContaining("still uploading") });
    up();
    expect((await first).ok).toBe(true);
    expect(cancel).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
