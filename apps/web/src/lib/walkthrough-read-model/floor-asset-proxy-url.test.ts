import { describe, expect, it } from "vitest";
import {
  floorAssetFileProxyUrl,
  floorAssetFileVersion,
} from "./floor-asset-proxy-url";

describe("floorAssetFileVersion", () => {
  it("is stable for the same storage path", () => {
    expect(floorAssetFileVersion("floors/upload-1.pdf")).toBe(
      floorAssetFileVersion("floors/upload-1.pdf"),
    );
  });

  it("changes when the storage path changes", () => {
    expect(floorAssetFileVersion("floors/upload-1.pdf")).not.toBe(
      floorAssetFileVersion("floors/upload-2.pdf"),
    );
  });
});

describe("floorAssetFileProxyUrl", () => {
  it("builds a versioned proxy URL from the asset id and storage path", () => {
    const asset = { id: "asset-1", storage_path: "floors/upload-1.pdf" };
    expect(floorAssetFileProxyUrl(asset)).toBe(
      `/api/floor-assets/asset-1/file?v=${floorAssetFileVersion(
        asset.storage_path,
      )}`,
    );
  });

  it("gets a new URL when the same asset points at replaced bytes", () => {
    const original = floorAssetFileProxyUrl({
      id: "asset-1",
      storage_path: "floors/upload-1.pdf",
    });
    const replaced = floorAssetFileProxyUrl({
      id: "asset-1",
      storage_path: "floors/upload-2.pdf",
    });
    expect(original).not.toBe(replaced);
  });
});
