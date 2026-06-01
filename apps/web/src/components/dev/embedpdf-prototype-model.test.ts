import { describe, expect, it } from "vitest";
import {
  base64ToArrayBuffer,
  clampNumber,
  getPreviewRenderScale,
  getRenderCacheKey,
  renderErrorPayload,
} from "./embedpdf-prototype-model";

describe("embedpdf prototype model", () => {
  it("builds stable render cache keys with rounded scale and dpr", () => {
    expect(
      getRenderCacheKey({
        documentId: "doc-1",
        pageIndex: 2,
        rotation: 1,
        scale: 1.23456,
        dpr: 2.345,
        withAnnotations: true,
      }),
    ).toBe("doc-1:2:1:1.235:2.35:ann");

    expect(
      getRenderCacheKey({
        documentId: "doc-1",
        pageIndex: 2,
        rotation: 1,
        scale: 1.2344,
        dpr: 2.344,
        withAnnotations: false,
      }),
    ).toBe("doc-1:2:1:1.234:2.34:base");
  });

  it("floors preview render scale within the preview bounds", () => {
    expect(getPreviewRenderScale(0.05)).toBe(0.1);
    expect(getPreviewRenderScale(0.34)).toBe(0.3);
    expect(getPreviewRenderScale(0.99)).toBe(0.9);
    expect(getPreviewRenderScale(4)).toBe(0.9);
  });

  it("normalizes render errors for telemetry logs", () => {
    const error = new Error("render failed");
    expect(renderErrorPayload(error)).toMatchObject({
      name: "Error",
      message: "render failed",
    });

    expect(
      renderErrorPayload({
        code: 9,
        name: "Cancelled",
        message: "stopped",
      }),
    ).toEqual({
      code: 9,
      name: "Cancelled",
      message: "stopped",
      details: '{"code":9,"name":"Cancelled","message":"stopped"}',
    });

    expect(renderErrorPayload("bad pdf")).toEqual({
      code: null,
      message: "bad pdf",
    });
  });

  it("falls back when render error details cannot be stringified", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(renderErrorPayload(circular)).toEqual({
      code: null,
      name: null,
      message: "[object Object]",
      details: null,
    });
  });

  it("clamps numbers and decodes base64 data", () => {
    expect(clampNumber(-1, 0, 2)).toBe(0);
    expect(clampNumber(1, 0, 2)).toBe(1);
    expect(clampNumber(3, 0, 2)).toBe(2);

    const encoded = Buffer.from("Walkthru", "utf8").toString("base64");
    expect(Buffer.from(base64ToArrayBuffer(encoded)).toString("utf8")).toBe("Walkthru");
  });
});
