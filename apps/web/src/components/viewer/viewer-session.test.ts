// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetViewerTransform,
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

  it("forgets the saved zoom and position after a new drawing version, but keeps the tool and page", () => {
    writeViewerSession("walkthrough-3", {
      activeTool: "pen",
      zoomMode: "custom",
      activePageKey: "floor-1:0",
      transform: { tx: 274, ty: 0, scale: 0.97 },
    });

    forgetViewerTransform("walkthrough-3");

    const restored = readViewerSession("walkthrough-3", bounds);
    expect(restored).toMatchObject({ activeTool: "pen", zoomMode: "fit-page", activePageKey: "floor-1:0" });
    expect(restored?.transform).toBeUndefined();
  });

  it("forgetting does nothing when no view was saved, and clears an unreadable one", () => {
    forgetViewerTransform("nothing-saved");
    expect(window.sessionStorage.getItem("walkthrough.viewerSession.v1:nothing-saved")).toBeNull();

    window.sessionStorage.setItem("walkthrough.viewerSession.v1:odd", "[1]");
    forgetViewerTransform("odd");
    expect(window.sessionStorage.getItem("walkthrough.viewerSession.v1:odd")).toBeNull();
  });
});
