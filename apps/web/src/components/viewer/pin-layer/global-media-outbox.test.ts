// @vitest-environment jsdom

import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/actions/media-actions", () => ({
  getSignedReadUrlForMediaAssetAction: vi.fn(),
}));
vi.mock("@/lib/pin-media", () => ({ uploadWalkthroughMedia: vi.fn() }));
vi.mock("@/lib/device-walkthrough/registry", () => ({ isDeviceWalkthrough: () => false }));

import { keepPendingMedia, listPendingMedia } from "@/lib/pending-media";
import {
  flushPendingGlobalMedia,
  listPendingGlobalMedia,
  onGlobalMediaSettled,
  uploadedGlobalMedia,
  uploadOrKeepGlobalMedia,
  type GlobalMediaEnv,
} from "./global-media-outbox";

function file(name = "lobby.jpg") {
  return new File(["jpeg-bytes"], name, { type: "image/jpeg" });
}

function env(upload: GlobalMediaEnv["upload"]): GlobalMediaEnv {
  return {
    upload,
    signedUrl: vi.fn(async () => ({ ok: true as const, signedReadUrl: "https://signed/x" })) as unknown as GlobalMediaEnv["signedUrl"],
  };
}

const uploaded = (id: string) =>
  vi.fn(async () => ({
    ok: true as const,
    mediaAssetId: id,
    createdDuringRecordingId: null,
    createdDuringRecordingStartedAt: null,
  }));

describe("walkthrough-wide photos with no connection (KAL-696)", () => {
  it("keeps a photo on this device when the server can't be reached", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = await uploadOrKeepGlobalMedia(
      { walkthroughId: "w-keep", localId: "g1", file: file(), kind: "photo" },
      env(offline),
    );
    expect(result).toEqual({ state: "waiting" });
    const kept = await listPendingGlobalMedia("w-keep");
    expect(kept.map((m) => [m.localId, m.nodeId])).toEqual([["g1", null]]);
  });

  it("shows a refusal as failed and keeps nothing", async () => {
    const refused = vi.fn(async () => ({ ok: false as const, reason: "Too big.", code: "server" as const }));
    const result = await uploadOrKeepGlobalMedia(
      { walkthroughId: "w-refuse", localId: "g1", file: file(), kind: "photo" },
      env(refused),
    );
    expect(result).toEqual({ state: "refused", reason: "Too big." });
    expect(await listPendingMedia("w-refuse")).toEqual([]);
  });

  it("sends kept photos when the connection is back, leaving Node photos alone", async () => {
    await keepPendingMedia({ localId: "g1", walkthroughId: "w-flush", nodeId: null, kind: "photo", file: file(), savedAt: 1 });
    await keepPendingMedia({ localId: "n1", walkthroughId: "w-flush", nodeId: "node-1", kind: "photo", file: file(), savedAt: 2 });
    const settled: string[] = [];
    const stop = onGlobalMediaSettled((walkthroughId, s) => settled.push(`${walkthroughId}:${s.localId}:${s.state}`));
    const upload = uploaded("asset-1");
    expect(await flushPendingGlobalMedia("w-flush", env(upload))).toBe(1);
    stop();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(settled).toEqual(["w-flush:g1:uploaded"]);
    expect(uploadedGlobalMedia("w-flush").map((m) => m.id)).toEqual(["asset-1"]);
    expect((await listPendingMedia("w-flush")).map((m) => m.localId)).toEqual(["n1"]);
  });

  it("stops at the first file that still can't reach the server", async () => {
    await keepPendingMedia({ localId: "a", walkthroughId: "w-stop", nodeId: null, kind: "photo", file: file(), savedAt: 1 });
    await keepPendingMedia({ localId: "b", walkthroughId: "w-stop", nodeId: null, kind: "photo", file: file(), savedAt: 2 });
    const offline = vi.fn(async () => ({
      ok: false as const,
      reason: "Upload failed — check your connection.",
      code: "transport" as const,
      transient: true,
    }));
    expect(await flushPendingGlobalMedia("w-stop", env(offline))).toBe(0);
    expect(offline).toHaveBeenCalledTimes(1);
    expect((await listPendingGlobalMedia("w-stop")).map((m) => m.localId)).toEqual(["a", "b"]);
  });
});
