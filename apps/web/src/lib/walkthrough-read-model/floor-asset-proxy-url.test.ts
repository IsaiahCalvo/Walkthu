import { describe, expect, it } from "vitest";
import {
  floorAssetFileProxyUrl,
  floorAssetFileVersion,
} from "./floor-asset-proxy-url";

describe("floorAssetFileVersion", () => {
  it("is stable for one storage path and changes for replaced bytes", () => {
    expect(floorAssetFileVersion("floors/upload-1.pdf")).toBe(
      floorAssetFileVersion("floors/upload-1.pdf"),
    );
    expect(floorAssetFileVersion("floors/upload-1.pdf")).not.toBe(
      floorAssetFileVersion("floors/upload-2.pdf"),
    );
  });
});

describe("floorAssetFileProxyUrl", () => {
  it("versions the private proxy URL by storage path", () => {
    const original = floorAssetFileProxyUrl({
      id: "asset-1",
      storage_path: "floors/upload-1.pdf",
    });
    const replaced = floorAssetFileProxyUrl({
      id: "asset-1",
      storage_path: "floors/upload-2.pdf",
    });

    expect(original).toBe(
      `/api/floor-assets/asset-1/file?v=${floorAssetFileVersion("floors/upload-1.pdf")}`,
    );
    expect(replaced).not.toBe(original);
  });
});
