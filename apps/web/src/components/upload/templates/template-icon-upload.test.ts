// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import {
  decodedHeicIconFileName,
  detectTemplateIconUpload,
  normalizeTemplateIconFile,
} from "./template-icon-upload";

function file(name: string, type = "") {
  return new File(["icon"], name, { type });
}

describe("template icon upload helpers", () => {
  it("falls back to known extensions when the browser does not provide a useful MIME type", () => {
    expect(detectTemplateIconUpload(file("badge.svg")).detectedType).toBe(
      "image/svg+xml",
    );
    expect(
      detectTemplateIconUpload(file("mark.PNG", "application/octet-stream"))
        .detectedType,
    ).toBe("image/png");
  });

  it("preserves useful browser MIME types", () => {
    const detection = detectTemplateIconUpload(file("custom.bin", "image/webp"));

    expect(detection).toEqual({
      extension: "bin",
      detectedType: "image/webp",
      isHeicFile: false,
    });
  });

  it("detects HEIC/HEIF from type or extension", () => {
    expect(detectTemplateIconUpload(file("photo.heic")).isHeicFile).toBe(true);
    expect(detectTemplateIconUpload(file("photo.HEIF")).detectedType).toBe(
      "image/heif",
    );
    expect(
      detectTemplateIconUpload(file("photo.bin", "image/heic")).isHeicFile,
    ).toBe(true);
  });

  it("normalizes files to the detected MIME type only when needed", () => {
    const svg = file("badge.svg");
    const normalized = normalizeTemplateIconFile(svg, "image/svg+xml");

    expect(normalized).not.toBe(svg);
    expect(normalized.name).toBe("badge.svg");
    expect(normalized.type).toBe("image/svg+xml");

    const png = file("badge.png", "image/png");
    expect(normalizeTemplateIconFile(png, "image/png")).toBe(png);
  });

  it("renames decoded HEIC/HEIF uploads as PNG files", () => {
    expect(decodedHeicIconFileName("badge.heic")).toBe("badge.png");
    expect(decodedHeicIconFileName("badge.HEIF")).toBe("badge.png");
    expect(decodedHeicIconFileName("badge.png")).toBe("badge.png");
  });
});
