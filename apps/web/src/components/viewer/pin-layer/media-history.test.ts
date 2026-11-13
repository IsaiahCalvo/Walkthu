import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/media-actions", () => ({
  deleteMediaAction: vi.fn(),
  restoreMediaAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/walkthrough-events")>()),
  dispatchWalkthroughEvent: vi.fn(),
}));

import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { MediaRecord } from "@/lib/walkthroughs";
import { INITIAL_PIN_STATE, pinReducer } from "./pin-state";
import {
  mediaDeleteCommand,
  replayMediaHistoryCommand,
} from "./use-media-history";

const photo: MediaRecord = {
  id: "m1",
  kind: "photo",
  node_id: "n1",
  captured_at_ms: 0,
  storage_path: "u/w/m1.jpg",
  signedUrl: "https://example.test/m1.jpg",
};

describe("media delete undo", () => {
  it("restores a node photo on undo and deletes it again on redo", async () => {
    const dispatch = vi.fn();
    const save = vi.fn(async () => true);
    const command = mediaDeleteCommand("w", photo);
    expect(
      await replayMediaHistoryCommand("undo", command, dispatch, save),
    ).toBe(true);
    expect(dispatch).toHaveBeenCalledWith({
      type: "MEDIA_RESTORED",
      pinId: "n1",
      record: photo,
    });
    expect(save).toHaveBeenCalledWith({ type: "restore", record: photo });
    await replayMediaHistoryCommand("redo", command, dispatch, save);
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "MEDIA_DELETED",
      pinId: "n1",
      mediaId: "m1",
    });
  });

  it("puts the photo back out of view when the restore fails", async () => {
    const dispatch = vi.fn();
    const ok = await replayMediaHistoryCommand(
      "undo",
      mediaDeleteCommand("w", photo),
      dispatch,
      async () => false,
    );
    expect(ok).toBe(false);
    expect(dispatch).toHaveBeenLastCalledWith({
      type: "MEDIA_DELETED",
      pinId: "n1",
      mediaId: "m1",
    });
  });

  it("uses an event for walkthrough-wide media", async () => {
    const global = { ...photo, node_id: null };
    await replayMediaHistoryCommand(
      "undo",
      mediaDeleteCommand("w", global),
      vi.fn(),
      async () => true,
    );
    expect(dispatchWalkthroughEvent).toHaveBeenCalledWith(
      "walkthrough.globalMedia.visibility",
      { walkthroughId: "w", mediaId: "m1", deleted: false },
    );
  });

  it("MEDIA_RESTORED shows the photo again even after it left confirmedMedia", () => {
    const deleted = pinReducer(INITIAL_PIN_STATE, {
      type: "MEDIA_DELETED",
      pinId: "n1",
      mediaId: "m1",
    });
    const restored = pinReducer(deleted, {
      type: "MEDIA_RESTORED",
      pinId: "n1",
      record: photo,
    });
    expect(restored.deletedMediaIds.has("m1")).toBe(false);
    expect(restored.confirmedMedia.get("n1")).toEqual([photo]);
  });
});
