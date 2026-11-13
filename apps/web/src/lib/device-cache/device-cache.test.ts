import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  readDeviceCacheEntry,
  retainOnlyDeviceCacheOwner,
  writeDeviceCacheEntry,
  type DeviceCacheEnv,
} from "./device-cache-db";
import { setDeviceCacheOwnerResolverForTests } from "./device-cache-owner";
import {
  loadCachedPdfBytes,
  looksLikePdf,
  storePdfBytes,
} from "./pdf-byte-cache";
import { loadCachedPagePreview, storePagePreview } from "./page-preview-cache";

function pdfBytes(size = 64) {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("%PDF-1.7\n"));
  return bytes;
}

let env: DeviceCacheEnv;
let clock = 1_000;

beforeEach(() => {
  clock = 1_000;
  env = { indexedDb: new IDBFactory(), now: () => clock };
  setDeviceCacheOwnerResolverForTests(async () => "user-a");
});

afterEach(() => {
  setDeviceCacheOwnerResolverForTests(null);
});

describe("pdf byte cache", () => {
  const key = { assetId: "asset-1", storagePath: "w/1/floor.pdf" };

  it("returns the stored bytes for the same asset and path", async () => {
    expect(await loadCachedPdfBytes(key, env)).toBeNull();
    expect(await storePdfBytes(key, pdfBytes(), env)).toBe(true);
    const loaded = await loadCachedPdfBytes(key, env);
    expect(loaded && Array.from(loaded)).toEqual(Array.from(pdfBytes()));
  });

  it("misses when the storage path differs", async () => {
    await storePdfBytes(key, pdfBytes(), env);
    expect(
      await loadCachedPdfBytes({ ...key, storagePath: "w/1/other.pdf" }, env),
    ).toBeNull();
  });

  it("refuses bytes that are not a PDF", async () => {
    expect(await storePdfBytes(key, new Uint8Array([1, 2, 3, 4, 5, 6]), env)).toBe(
      false,
    );
    expect(looksLikePdf(new Uint8Array([0, 0, ...pdfBytes(16)]))).toBe(true);
  });

  it("caches nothing when nobody is signed in", async () => {
    setDeviceCacheOwnerResolverForTests(async () => null);
    expect(await storePdfBytes(key, pdfBytes(), env)).toBe(false);
    expect(await loadCachedPdfBytes(key, env)).toBeNull();
  });

  it("drops another account's files when a new account signs in", async () => {
    await storePdfBytes(key, pdfBytes(), env);
    setDeviceCacheOwnerResolverForTests(async () => "user-b");
    expect(await loadCachedPdfBytes(key, env)).toBeNull();
    setDeviceCacheOwnerResolverForTests(async () => "user-a");
    expect(await loadCachedPdfBytes(key, env)).toBeNull();
  });

  it("works as a no-op without IndexedDB", async () => {
    const none = { indexedDb: null };
    expect(await storePdfBytes(key, pdfBytes(), none)).toBe(false);
    expect(await loadCachedPdfBytes(key, none)).toBeNull();
  });
});

describe("device cache budget", () => {
  it("prunes least recently used entries past the budget", async () => {
    await writeDeviceCacheEntry("pdfBytes", "u", "a", { n: 1 }, 40, 100, env);
    clock += 1;
    await writeDeviceCacheEntry("pdfBytes", "u", "b", { n: 2 }, 40, 100, env);
    clock += 1;
    // Reading "a" makes "b" the oldest.
    expect(await readDeviceCacheEntry("pdfBytes", "u", "a", env)).toEqual({ n: 1 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    clock += 1;
    await writeDeviceCacheEntry("pdfBytes", "u", "c", { n: 3 }, 40, 100, env);
    expect(await readDeviceCacheEntry("pdfBytes", "u", "a", env)).toEqual({ n: 1 });
    expect(await readDeviceCacheEntry("pdfBytes", "u", "b", env)).toBeNull();
    expect(await readDeviceCacheEntry("pdfBytes", "u", "c", env)).toEqual({ n: 3 });
  });

  it("refuses a single entry larger than the budget", async () => {
    expect(
      await writeDeviceCacheEntry("pdfBytes", "u", "big", { n: 1 }, 101, 100, env),
    ).toBe(false);
  });

  it("keeps only the named owner", async () => {
    await writeDeviceCacheEntry("pagePreviews", "u1", "a", { n: 1 }, 1, 100, env);
    await writeDeviceCacheEntry("pagePreviews", "u2", "b", { n: 2 }, 1, 100, env);
    await retainOnlyDeviceCacheOwner("u2", env);
    expect(await readDeviceCacheEntry("pagePreviews", "u1", "a", env)).toBeNull();
    expect(await readDeviceCacheEntry("pagePreviews", "u2", "b", env)).toEqual({ n: 2 });
  });
});

describe("page preview cache", () => {
  const key = { assetId: "asset-1", storagePath: "w/1/floor.pdf" };
  const preview = { src: "data:image/jpeg;base64,AAAA", width: 120, height: 90 };

  it("stores previews per page", async () => {
    await storePagePreview(key, 2, preview, env);
    expect(await loadCachedPagePreview(key, 2, env)).toEqual(preview);
    expect(await loadCachedPagePreview(key, 1, env)).toBeNull();
  });

  it("refuses non-image sources", async () => {
    expect(
      await storePagePreview(key, 0, { ...preview, src: "javascript:alert(1)" }, env),
    ).toBe(false);
  });
});
