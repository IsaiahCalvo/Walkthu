import { createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { pageKey, validJpeg, versionKey } from "./editedPlanCache";

vi.mock("expo-file-system/legacy", () => ({ cacheDirectory: null }));
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (algorithm: string, input: string) =>
    createHash(algorithm).update(input).digest("hex"),
}));

it("keeps cached PDF edits separate across accounts, copies and source pages", async () => {
  const scope = { userId: "u", walkthroughId: "w", floorId: "f", assetId: "a" };
  const sheet = { pageIndex: 1, sourcePageIndex: 0 };
  const keys = await Promise.all([
    pageKey(scope, sheet),
    pageKey({ ...scope, userId: "other" }, sheet),
    pageKey({ ...scope, assetId: "new" }, sheet),
    pageKey(scope, { ...sheet, pageIndex: 2 }),
    pageKey(scope, { pageIndex: 1 }),
  ]);
  expect(new Set(keys).size).toBe(keys.length);
});

it("refreshes on edit or removal but ignores query ordering", async () => {
  const a = { source_asset_id: "pdf", source_annotation_id: "a", revision: 1 };
  const b = { ...a, source_annotation_id: "b" };
  const key = await versionKey([a, b]);
  expect(await versionKey([b, a])).toBe(key);
  expect(await versionKey([a])).not.toBe(key);
  expect(await versionKey([a, { ...b, revision: 2 }])).not.toBe(key);
});

it("rejects unrelated or oversized WebView payloads", () => {
  expect(validJpeg("data:image/jpeg;base64,/9j/AA==")).toBe(true);
  expect(validJpeg("file:///private/image.jpg")).toBe(false);
  expect(validJpeg("data:image/jpeg;base64,/9j/" + "A".repeat(16 * 1024 * 1024))).toBe(false);
});
