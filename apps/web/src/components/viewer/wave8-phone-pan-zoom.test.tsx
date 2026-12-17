// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { clampTransform } from "./viewer-transform";
import { useViewerZoomControls } from "./use-viewer-zoom-controls";
import {
  SIDEBAR_CLOSED_CLASS,
  SIDEBAR_OPEN_CLASS,
  SIDEBAR_OUTER_CLASS,
} from "./pin-layer/pin-sidebar-styles";

describe("Walkthru Wave 8 phone pan, zoom, and sidebar fixes (#370, #374, #386, #390)", () => {
  it("allows phone horizontal overscroll pan when overscrollX > 0 even if contentW <= viewportW (#386)", () => {
    const panned = clampTransform(
      { tx: -40, ty: 0, scale: 0.48 },
      393,
      740,
      792,
      612,
      96,
    );
    expect(panned.tx).toBe(-40);
  });

  it("docks PinSidebar as the shared bottom sheet on phone so the plan and header stay visible (#370)", () => {
    // A phone draws the Node panel in PhoneSheet (Standard and Full heights);
    // the aside's classes are the desk's side panel only.
    const panel = readFileSync(path.resolve(__dirname, "pin-layer/pin-sidebar-panel.tsx"), "utf8");
    expect(panel).toMatch(/<PhoneSheet[\s\S]*?expandable/);
    expect(SIDEBAR_OUTER_CLASS).not.toContain("phone:");
    expect(SIDEBAR_OPEN_CLASS).toBe("translate-x-0");
    expect(SIDEBAR_CLOSED_CLASS).toBe("translate-x-full");
  });

  it("anchors zoom + on the active page visible midpoint so phone zoom keeps page 1 in view (#390)", () => {
    const viewport = document.createElement("div");
    Object.defineProperty(viewport, "clientWidth", { value: 393 });
    Object.defineProperty(viewport, "clientHeight", { value: 740 });
    viewport.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 393, bottom: 740, width: 393, height: 740 } as DOMRect);

    const layer = document.createElement("div");
    const page1 = document.createElement("div");
    page1.dataset.pageKey = "floor-1:0";
    page1.getBoundingClientRect = () =>
      ({ top: 0, left: 0, right: 320, bottom: 240, width: 320, height: 240 } as DOMRect);
    layer.appendChild(page1);

    const transformRef = { current: { tx: 0, ty: 0, scale: 0.4 } };
    const layerNaturalRef = { current: { w: 800, h: 2400 } };
    const zoomPerfRef = { current: { lastAt: 0, lastScale: 0.4 } };
    const applyLiveTransform = vi.fn((next) => {
      transformRef.current = next;
    });

    const { result } = renderHook(() =>
      useViewerZoomControls({
        viewportRef: { current: viewport },
        zoomLayerRef: { current: layer },
        activePageKey: "floor-1:0",
        transformRef,
        layerNaturalRef,
        zoomPerfRef,
        applyLiveTransform,
        setZoomMode: vi.fn(),
        notifyViewerInteraction: vi.fn(),
      }),
    );

    act(() => {
      result.current.onZoomIn();
    });

    expect(applyLiveTransform).toHaveBeenCalledTimes(1);
    const next = applyLiveTransform.mock.calls[0][0];
    // Anchoring on page 1 (midpoint y=120) shifts ty by only -24px instead of -74px (viewport midpoint y=370)
    expect(next.ty).toBeGreaterThan(-30);
  });
});
