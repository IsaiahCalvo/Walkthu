import { describe, expect, it } from "vitest";
import type { MediaRecord } from "@/lib/walkthroughs";
import { INITIAL_PIN_STATE, pinReducer, type PendingMediaUpload } from "./pin-state";
import {
  confirmPendingMediaUpload,
  deleteConfirmedMedia,
  pruneUploadedPendingUploads,
  retryPendingMediaUpload,
} from "./pin-state-media";

const upload = (
  localId: string,
  status: PendingMediaUpload["status"],
  overrides: Partial<PendingMediaUpload> = {},
): PendingMediaUpload => ({
  localId,
  fileName: `${localId}.jpg`,
  kind: "photo",
  status,
  ...overrides,
});

const media = (id: string): MediaRecord => ({
  id,
  kind: "photo",
  node_id: "pin-1",
  captured_at_ms: 0,
  storage_path: `${id}.jpg`,
  signedUrl: null,
});

describe("pin state media helpers", () => {
  it("prunes uploaded pending rows and drops empty pin keys", () => {
    const pending = new Map<string, PendingMediaUpload[]>([
      ["pin-1", [upload("uploaded", "uploaded"), upload("failed", "error")]],
      ["pin-2", [upload("done", "uploaded")]],
    ]);

    expect(pruneUploadedPendingUploads(pending, "pin-1").get("pin-1")).toEqual([
      upload("failed", "error"),
    ]);
    expect(pruneUploadedPendingUploads(pending, "pin-2").has("pin-2")).toBe(false);
  });

  it("retries a failed row without mutating the original pending map", () => {
    const pending = new Map<string, PendingMediaUpload[]>([
      ["pin-1", [upload("local-1", "error", { error: "Network" })]],
    ]);

    const next = retryPendingMediaUpload(pending, "pin-1", "local-1");

    expect(next.get("pin-1")).toEqual([upload("local-1", "uploading")]);
    expect(pending.get("pin-1")).toEqual([
      upload("local-1", "error", { error: "Network" }),
    ]);
  });

  it("confirms uploads, preserves retryable file-backed rows, and dedupes records", () => {
    const existingRecord = media("media-1");
    const pending = new Map<string, PendingMediaUpload[]>([
      ["pin-1", [upload("local-1", "uploading", { file: {} as File })]],
    ]);
    const confirmed = new Map<string, MediaRecord[]>([["pin-1", [existingRecord]]]);

    const next = confirmPendingMediaUpload({
      pendingMediaUploads: pending,
      confirmedMedia: confirmed,
      pinId: "pin-1",
      localId: "local-1",
      record: existingRecord,
    });

    expect(next.pendingMediaUploads.get("pin-1")).toEqual([
      upload("local-1", "uploaded", { file: {} as File, mediaId: "media-1" }),
    ]);
    expect(next.confirmedMedia.get("pin-1")).toEqual([existingRecord]);
  });

  it("removes deleted confirmed media and drops empty keys", () => {
    const confirmed = new Map<string, MediaRecord[]>([["pin-1", [media("media-1")]]]);

    const next = deleteConfirmedMedia(confirmed, "pin-1", "media-1");

    expect(next.has("pin-1")).toBe(false);
    expect(confirmed.has("pin-1")).toBe(true);
  });

  it("takes off a file another tab sent, but not one on its way from here", () => {
    const pendingMediaUploads = new Map([["pin-1", [upload("kept", "waiting"), upload("going", "uploading")]]]);
    const state = { ...INITIAL_PIN_STATE, pendingMediaUploads };
    expect(pinReducer(state, { type: "MEDIA_WAITING_GONE", localId: "kept" }).pendingMediaUploads.get("pin-1")).toEqual([upload("going", "uploading")]);
    expect(pinReducer(state, { type: "MEDIA_WAITING_GONE", localId: "going" })).toBe(state);
  });
});
