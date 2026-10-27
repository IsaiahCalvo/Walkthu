// @vitest-environment jsdom

import { computePosition } from "@floating-ui/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getPopupPortalRoot,
  getPopupPositionMiddleware,
  getPopupScaleFactors,
  getPopupTransformOrigin,
  getPopupViewportBoundary,
  getPopupVisibleViewportRect,
} from "./use-popup-floating-position";

type Rect = { x: number; y: number; width: number; height: number };

function setElementRect(element: HTMLElement, rect: Rect) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    ...rect, left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height,
    toJSON: () => rect,
  } as DOMRect);
}

async function positionPopup(reference: Rect, bounds: Rect, portalRoot?: HTMLElement) {
  const boundary = portalRoot?.querySelector<HTMLElement>('[data-testid="viewer-viewport"]') ?? document.createElement("div");
  setElementRect(boundary, bounds);
  const referenceElement = document.createElement("button");
  const floating = document.createElement("div");
  const arrow = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const floatingDimensions = () => {
    const maxWidth = Number.parseFloat(floating.style.getPropertyValue("--pin-popup-max-width"));
    return { width: Number.isFinite(maxWidth) ? Math.min(220, maxWidth) : 220, height: 100 };
  };
  const getClippingRect = vi.fn(({ boundary: clippingBoundary, rootBoundary }: { boundary: unknown; rootBoundary: unknown }) => {
    const clip = clippingBoundary === boundary ? bounds : { x: 0, y: 0, width: 1365, height: 900 };
    if (typeof rootBoundary !== "object" || rootBoundary === null) return clip;
    const root = rootBoundary as Rect;
    const x = Math.max(clip.x, root.x);
    const y = Math.max(clip.y, root.y);
    return { x, y, width: Math.max(0, Math.min(clip.x + clip.width, root.x + root.width) - x), height: Math.max(0, Math.min(clip.y + clip.height, root.y + root.height) - y) };
  });
  const result = await computePosition(referenceElement, floating, {
    placement: "top",
    middleware: getPopupPositionMiddleware({ boundary, portalRoot, pinGapPx: 8, arrowElement: arrow }),
    platform: {
      getElementRects: () => ({ reference, floating: { x: 0, y: 0, ...floatingDimensions() } }),
      getClippingRect,
      getDimensions: (element) => element === floating ? floatingDimensions() : { width: 14, height: 14 },
      getOffsetParent: () => window,
      convertOffsetParentRelativeRectToViewportRelativeRect: ({ rect }) => rect,
      getDocumentElement: () => document.documentElement,
      getClientRects: () => [],
      isRTL: () => false,
      getScale: () => ({ x: 1, y: 1 }),
      isElement: (element) => element instanceof Element,
    },
  });
  return { ...result, getClippingRect, boundary, floatingDimensions: floatingDimensions(), floating };
}

describe("popup floating position helpers", () => {
  const originalWindowWidth = Object.getOwnPropertyDescriptor(window, "innerWidth")!;
  const setWindowWidth = (width: number) => Object.defineProperty(window, "innerWidth", { configurable: true, value: width });
  afterEach(() => {
    document.body.replaceChildren();
    Object.defineProperty(window, "innerWidth", originalWindowWidth);
  });
  it("keeps popup scale capped while matching pin visual scale behavior", () => {
    expect(getPopupScaleFactors(0)).toEqual({
      pinVisualScale: 0.01,
      popupScale: 0.01,
    });
    expect(getPopupScaleFactors(0.5)).toEqual({
      pinVisualScale: 0.5,
      popupScale: 0.5,
    });
    expect(getPopupScaleFactors(4)).toEqual({
      pinVisualScale: 2,
      popupScale: 1,
    });
  });

  it("anchors scale from the side nearest the pin", () => {
    expect(getPopupTransformOrigin("top")).toBe("50% 100%");
    expect(getPopupTransformOrigin("top-start")).toBe("50% 100%");
    expect(getPopupTransformOrigin("bottom")).toBe("50% 0%");
    expect(getPopupTransformOrigin("left-end")).toBe("100% 50%");
    expect(getPopupTransformOrigin("right")).toBe("0% 50%");
  });

  it("keeps the scaled arrow at its pin after the card shifts sideways", () => {
    expect(getPopupTransformOrigin("top", { x: 8 })).toBe("8px 100%");
    expect(getPopupTransformOrigin("bottom", { x: 212 })).toBe("212px 0%");
    expect(getPopupTransformOrigin("left", { y: 20 })).toBe("100% 20px");
    expect(getPopupTransformOrigin("right", { y: 80 })).toBe("0% 80px");
  });

  it("uses the pin's own portal and floorplan viewport among cached viewers", () => {
    const first = document.createElement("div");
    first.dataset.popupPortal = "";
    const second = first.cloneNode() as HTMLDivElement;
    const viewport = document.createElement("div");
    viewport.dataset.testid = "viewer-viewport";
    const pin = document.createElement("button");
    viewport.append(pin);
    second.append(viewport);
    document.body.append(first, second);
    expect(getPopupPortalRoot()).toBe(first);
    expect(getPopupPortalRoot(pin)).toBe(second);
    expect(getPopupViewportBoundary(pin)).toBe(viewport);
    expect(getPopupViewportBoundary(null)).toBeUndefined();
  });

  it("keeps left-edge popup controls clear of the floor rail", async () => {
    const result = await positionPopup(
      { x: 63, y: 380, width: 22, height: 22 },
      { x: 60, y: 100, width: 673, height: 720 },
    );
    expect(result.x).toBe(68);
    expect(result.y).toBe(272);
    expect(result.placement).toBe("top");
    expect(result.getClippingRect).toHaveBeenCalledWith(expect.objectContaining({ boundary: result.boundary }));
    const arrowCenter = result.middlewareData.arrow!.x! + 7;
    expect(result.x + arrowCenter).toBe(75);
    expect(getPopupTransformOrigin(result.placement, { x: arrowCenter })).toBe("7px 100%");
  });

  it("keeps right-edge controls clear of an open Notes rail or pin sidebar", async () => {
    const result = await positionPopup(
      { x: 701, y: 380, width: 22, height: 22 },
      { x: 60, y: 100, width: 673, height: 720 },
    );
    expect(result.x + 220).toBe(725);
    expect(result.placement).toBe("top");
  });

  it("preserves centered anchors and flips below pins at the viewport top", async () => {
    const bounds = { x: 60, y: 100, width: 673, height: 720 };
    const centered = await positionPopup({ x: 389, y: 380, width: 22, height: 22 }, bounds);
    expect(centered.x).toBe(290);
    expect(centered.y).toBe(272);
    const top = await positionPopup({ x: 389, y: 105, width: 22, height: 22 }, bounds);
    expect(top.placement).toBe("bottom");
    expect(top.x).toBe(290);
    expect(top.y).toBe(135);
  });

  it("keeps a popup inside a narrow mobile floorplan viewport", async () => {
    const result = await positionPopup(
      { x: 300, y: 210, width: 22, height: 22 },
      { x: 48, y: 80, width: 294, height: 520 },
    );
    expect(result.x).toBeGreaterThanOrEqual(56);
    expect(result.x + 220).toBeLessThanOrEqual(334);
    expect(result.y).toBeGreaterThanOrEqual(88);
    expect(result.y + 100).toBeLessThanOrEqual(592);
  });

  it("shrinks the card inside the actual320px rail-free strip even when its viewport extends under the floor rail", async () => {
    setWindowWidth(320);
    const portal = document.createElement("div");
    setElementRect(portal, { x: 7, y: 221.5, width: 306, height: 518.5 });
    const floorRail = document.createElement("aside");
    floorRail.dataset.testid = "floor-rail";
    setElementRect(floorRail, { x: 7, y: 221.5, width: 48, height: 518.5 });
    const notesRail = document.createElement("aside");
    notesRail.dataset.testid = "global-workspace-panel";
    setElementRect(notesRail, { x: 208, y: 221.5, width: 105, height: 518.5 });
    const viewport = document.createElement("div");
    viewport.dataset.testid = "viewer-viewport";
    portal.append(floorRail, viewport, notesRail);
    const viewportRect = { x: -3, y: 221.5, width: 210, height: 518.5 };
    const result = await positionPopup({ x: 57, y: 299, width: 22, height: 22 }, viewportRect, portal);
    expect(getPopupVisibleViewportRect(viewport, portal)).toEqual({ x: 55, y: 221.5, width: 152, height: 518.5 });
    expect(result.floatingDimensions.width).toBe(136);
    expect(result.x).toBe(63);
    expect(result.x + result.floatingDimensions.width).toBe(199);
    expect(result.floating.style.getPropertyValue("--pin-popup-max-width")).toBe("136px");
    expect(result.floating.style.getPropertyValue("--pin-popup-z-index")).toBe("76");

    // Reopening a fixed rail updates both the card width and its placement.
    vi.mocked(notesRail.getBoundingClientRect).mockReturnValue({ left: 190, right: 313, top: 221.5, bottom: 740, x: 190, y: 221.5, width: 123, height: 518.5, toJSON: () => ({}) } as DOMRect);
    const narrower = await positionPopup({ x: 57, y: 299, width: 22, height: 22 }, viewportRect, portal);
    expect(narrower.floatingDimensions.width).toBe(119);
    expect(narrower.x + narrower.floatingDimensions.width).toBe(182);
  });

  it.each([320, 390, 640, 641, 1024])("sets popup priority directly at viewport width %i", async (width) => {
    setWindowWidth(width);
    const result = await positionPopup(
      { x: 75, y: 210, width: 22, height: 22 },
      { x: 48, y: 80, width: width - 96, height: 520 },
    );
    expect(result.floating.style.getPropertyValue("--pin-popup-z-index")).toBe(width <= 640 ? "76" : "10");
  });
});
