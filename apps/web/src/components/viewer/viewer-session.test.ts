// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isToolId,
  isZoomMode,
  readViewerSession,
  writeViewerSession,
} from "./viewer-session";

const bounds = { min: 0.25, max: 14 };

describe("viewer session", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.useRealTimers();
  });

  it("rejects invalid JSON and empty snapshots", () => {
    window.sessionStorage.setItem("walkthrough.viewerSession.v1:bad", "{");
    window.sessionStorage.setItem(
      "walkthrough.viewerSession.v1:empty",
      JSON.stringify({ activeTool: "unknown", zoomMode: "wide" }),
    );

    expect(readViewerSession("bad", bounds)).toBeNull();
    expect(readViewerSession("empty", bounds)).toBeNull();
  });

  it("keeps only recognized tool and zoom modes", () => {
    expect(isToolId("place-node")).toBe(true);
    expect(isToolId("shape-arrow")).toBe(true);
    expect(isToolId("lasso")).toBe(false);
    expect(isZoomMode("fit-width")).toBe(true);
    expect(isZoomMode("full-page")).toBe(false);
  });

  it("restores active page and clamps transform scale", () => {
    window.sessionStorage.setItem(
      "walkthrough.viewerSession.v1:walkthrough-1",
      JSON.stringify({
        activeTool: "pan",
        zoomMode: "custom",
        activePageKey: "floor-1:2",
        transform: { tx: 10, ty: -20, scale: 99 },
        updatedAt: 123,
      }),
    );

    expect(readViewerSession("walkthrough-1", bounds)).toEqual({
      activeTool: "pan",
      zoomMode: "custom",
      activePageKey: "floor-1:2",
      transform: { tx: 10, ty: -20, scale: 14 },
      updatedAt: 123,
    });
  });

  it("writes a timestamped snapshot", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-29T12:00:00Z"));

    writeViewerSession("walkthrough-2", {
      activeTool: "select",
      zoomMode: "fit-page",
      activePageKey: null,
      transform: { tx: 1, ty: 2, scale: 3 },
    });

    expect(readViewerSession("walkthrough-2", bounds)).toEqual({
      activeTool: "select",
      zoomMode: "fit-page",
      activePageKey: null,
      transform: { tx: 1, ty: 2, scale: 3 },
      updatedAt: new Date("2026-05-29T12:00:00Z").getTime(),
    });
  });
});
