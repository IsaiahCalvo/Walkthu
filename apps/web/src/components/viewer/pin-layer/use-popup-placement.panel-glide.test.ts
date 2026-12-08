// @vitest-environment jsdom
// Tester on PR 910: while a side panel glides, the Node card did not follow
// the drawing. The viewport takes its new edges at once and is still drawn
// on its old ones until the glide ends (lib/panel-glide.ts), so the card was
// pushed inside the new edges while its node was still sliding there. The
// card now keeps inside where the viewport is drawn, frame by frame.
import { computePosition, type Platform } from "@floating-ui/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PANEL_GLIDE_ID, panelGlideClipRect } from "@/lib/panel-glide";
import {
  POPUP_VIEWPORT_MARGIN,
  followPanelGlide,
  popupPlacementMiddleware,
  type RectBox,
} from "./use-popup-floating-position";

type Box = { x: number; y: number; width: number; height: number };

const NODE = 22;
const CARD = { width: 320, height: 300 };
// The Pages panel just opened at 1280: the viewport's box starts at 373, but
// its clip still paints from 76, where the node is drawn at this frame.
const NEW_BOX: Box = { x: 373, y: 40, width: 851, height: 820 };
const DRAWN: RectBox = { left: 76, top: 40, right: 1224, bottom: 860, width: 1148, height: 820 };

function isRect(value: unknown): value is Box {
  return !!value && typeof value === "object" && "width" in value && "x" in value;
}

async function placeAt(nodeX: number, getBoundaryRect?: () => RectBox | null) {
  const node = { x: nodeX - NODE / 2, y: 500, width: NODE, height: NODE };
  const platform: Partial<Platform> = {
    getElementRects: async () => ({ reference: node, floating: { x: 0, y: 0, ...CARD } }),
    // Floating UI hands a Rect boundary straight through; an element
    // boundary is the viewport's box.
    getClippingRect: async ({ boundary }) => (isRect(boundary) ? boundary : NEW_BOX),
    getDimensions: async () => ({ width: 8, height: 8 }),
  };
  const out = await computePosition(
    { getBoundingClientRect: () => ({ ...node, left: node.x, top: node.y, right: node.x + NODE, bottom: node.y + NODE }) } as never,
    {} as never,
    {
      placement: "top",
      middleware: popupPlacementMiddleware({
        gap: 8,
        boundary: {} as HTMLElement,
        getBoundaryRect,
      }),
      platform: platform as Platform,
    },
  );
  return { left: out.x, centre: out.x + CARD.width / 2 };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the Node card follows the drawing while a side panel glides", () => {
  it("stays over its node in the strip the panel has not covered yet", async () => {
    const card = await placeAt(200, () => DRAWN);
    expect(card.left).toBeGreaterThanOrEqual(DRAWN.left + POPUP_VIEWPORT_MARGIN - 0.5);
    expect(card.left).toBeLessThan(NEW_BOX.x);
  });

  it("keeps inside the viewport's box once no glide plays", async () => {
    const card = await placeAt(200, () => null);
    expect(card.left).toBeGreaterThanOrEqual(NEW_BOX.x + POPUP_VIEWPORT_MARGIN - 0.5);
    const noHook = await placeAt(200);
    expect(noHook.left).toBe(card.left);
  });
});

function viewportWithGlide(inset: string | null) {
  const node = document.createElement("div");
  node.getBoundingClientRect = () =>
    ({ left: 373, top: 40, right: 1224, bottom: 860, width: 851, height: 820, x: 373, y: 40, toJSON() {} }) as DOMRect;
  const anims = inset ? [{ id: PANEL_GLIDE_ID }] : [{ id: "something-else" }];
  (node as unknown as { getAnimations: () => unknown[] }).getAnimations = () => anims;
  const real = window.getComputedStyle;
  vi.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) =>
    el === node ? ({ clipPath: inset ?? "none" } as CSSStyleDeclaration) : real(el, pseudo),
  );
  return node;
}

describe("panelGlideClipRect", () => {
  it("is where the viewport is drawn while its glide plays", () => {
    const node = viewportWithGlide("inset(0px 0px 0px -297px)");
    expect(panelGlideClipRect(node)).toEqual({ left: 76, top: 40, right: 1224, bottom: 860, width: 1148, height: 820 });
  });

  it("is null when no panel glide plays", () => {
    expect(panelGlideClipRect(viewportWithGlide(null))).toBeNull();
  });
});

describe("followPanelGlide", () => {
  it("re-places the card on each frame of a glide and once after it, then stops", () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    const cancel = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", cancel);
    let running = true;
    const node = document.createElement("div");
    (node as unknown as { getAnimations: () => unknown[] }).getAnimations = () => (running ? [{ id: PANEL_GLIDE_ID }] : []);
    vi.spyOn(window, "getComputedStyle").mockImplementation(() => ({ clipPath: "inset(0px)" }) as CSSStyleDeclaration);
    const update = vi.fn();
    const stop = followPanelGlide(node, update);
    const tick = () => frames[frames.length - 1](0);
    tick();
    tick();
    expect(update).toHaveBeenCalledTimes(2);
    running = false;
    tick();
    expect(update).toHaveBeenCalledTimes(3);
    tick();
    tick();
    expect(update).toHaveBeenCalledTimes(3);
    stop();
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});
