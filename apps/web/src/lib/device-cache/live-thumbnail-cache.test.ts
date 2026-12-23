import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clearDeviceWalkthroughsForTests, markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import type { DeviceCacheEnv } from "./device-cache-db";
import { setDeviceCacheOwnerResolverForTests } from "./device-cache-owner";
import {
  loadLiveThumbnail,
  removeLiveThumbnail,
  storeLiveThumbnail,
  type LiveThumbnail,
} from "./live-thumbnail-cache";

const picture: LiveThumbnail = {
  src: "data:image/png;base64,AAAA",
  width: 40,
  height: 30,
  signature: "first-page",
  capturedAt: 1,
};

let env: DeviceCacheEnv;

beforeEach(() => {
  env = { indexedDb: new IDBFactory(), now: () => 1_000 };
  setDeviceCacheOwnerResolverForTests(async () => null);
});

afterEach(() => {
  setDeviceCacheOwnerResolverForTests(null);
  clearDeviceWalkthroughsForTests();
});

describe("Home pictures with no account", () => {
  it("keeps the picture of a file on this device, and drops it with the file", async () => {
    markDeviceWalkthrough("file-1");
    expect(await storeLiveThumbnail("file-1", picture, env)).toBe(true);
    expect((await loadLiveThumbnail("file-1", env))?.src).toBe(picture.src);
    await removeLiveThumbnail("file-1", env);
    expect(await loadLiveThumbnail("file-1", env)).toBeNull();
  });

  it("keeps nothing of a walk that is not a file on this device (a public share link)", async () => {
    expect(await storeLiveThumbnail("shared-walk", picture, env)).toBe(false);
    expect(await loadLiveThumbnail("shared-walk", env)).toBeNull();
  });

  it("never shows an account's picture to someone signed out", async () => {
    setDeviceCacheOwnerResolverForTests(async () => "user-a");
    expect(await storeLiveThumbnail("walk-1", picture, env)).toBe(true);
    setDeviceCacheOwnerResolverForTests(async () => null);
    expect(await loadLiveThumbnail("walk-1", env)).toBeNull();
  });
});
