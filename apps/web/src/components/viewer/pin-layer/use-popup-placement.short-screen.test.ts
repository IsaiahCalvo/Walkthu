import { computePosition, type Platform } from "@floating-ui/react";
import { describe, expect, it } from "vitest";
import {
  POPUP_MAX_HEIGHT_VAR,
  POPUP_MIN_MAX_HEIGHT,
  POPUP_PLACEMENT,
  computePopupBoundaryPadding,
  popupPlacementMiddleware,
} from "./use-popup-floating-position";
import { POPUP_BODY_CLASS, POPUP_CARD_STAGE_CLASS } from "./popup-styles";

type Box = { x: number; y: number; width: number; height: number };

// A phone held sideways: the drawing's viewport is 250 px tall, and the tool
// options row lies over its top 48 px.
const VIEWPORT: Box = { x: 48, y: 93, width: 756, height: 250 };
const SUBROW = { left: 48, top: 93, right: 804, bottom: 141, width: 756, height: 48, side: "top" as const };
const CARD = { width: 220, height: 330 };
const NODE = 22;

function fakePlatform(node: Box): Platform {
  return {
    getElementRects: async () => ({ reference: node, floating: { x: 0, y: 0, ...CARD } }),
    getClippingRect: async () => VIEWPORT,
    getDimensions: async () => ({ width: 8, height: 8 }),
  } as Partial<Platform> as Platform;
}

async function capFor(nodeY: number, scale = 1) {
  const props = new Map<string, string>();
  const floating = { style: { setProperty: (k: string, v: string) => props.set(k, v) } };
  const node = { x: 400, y: nodeY, width: NODE, height: NODE };
  await computePosition(
    { getBoundingClientRect: () => ({ ...node, top: node.y, left: node.x, right: node.x + NODE, bottom: node.y + NODE }) } as never,
    floating as never,
    {
      placement: POPUP_PLACEMENT,
      middleware: popupPlacementMiddleware({
        gap: 8,
        scale,
        getObstacles: () => [SUBROW],
        getViewportRect: () => ({
          left: VIEWPORT.x,
          top: VIEWPORT.y,
          right: VIEWPORT.x + VIEWPORT.width,
          bottom: VIEWPORT.y + VIEWPORT.height,
          width: VIEWPORT.width,
          height: VIEWPORT.height,
        }),
      }),
      platform: fakePlatform(node),
    },
  );
  return props.get(POPUP_MAX_HEIGHT_VAR);
}

// Sweep, Dec 2: on a phone held sideways the Node card's head slid under the
// tool options row (its Close out of reach), and on a small phone its Notes
// tab ran under the pinned tools bar.
describe("Node pop-up on a short screen", () => {
  it("caps the card to the true room below the options row, never more", async () => {
    const cap = await capFor(200);
    expect(cap).toBeDefined();
    const px = Number.parseInt(cap ?? "0", 10);
    // 250 tall, less the row (48) and its gap (8), less the bottom margin (10).
    expect(px).toBeLessThanOrEqual(250 - 56 - 10);
    expect(px).toBeGreaterThanOrEqual(POPUP_MIN_MAX_HEIGHT);
  });

  it("sets the cap in the card's own pixels when it is scaled down", async () => {
    const full = Number.parseInt((await capFor(200, 1)) ?? "0", 10);
    const scaled = Number.parseInt((await capFor(200, 0.85)) ?? "0", 10);
    expect(scaled).toBeGreaterThanOrEqual(full);
  });

  it("measures the room without bending it to fit the card", () => {
    const viewport = { left: 48, top: 93, right: 804, bottom: 343, width: 756, height: 250 };
    const raw = computePopupBoundaryPadding({ viewport, floating: CARD, obstacles: [SUBROW], squeeze: false });
    expect(raw.top).toBe(141 - 93 + 8);
    const bent = computePopupBoundaryPadding({ viewport, floating: CARD, obstacles: [SUBROW] });
    expect(bent.top).toBeLessThan(raw.top);
  });

  it("lets the tab body give up the height, not the head rows", () => {
    expect(POPUP_CARD_STAGE_CLASS.full).toContain("max-h-[var(--popup-max-h,none)]");
    expect(POPUP_CARD_STAGE_CLASS.full).toContain("flex-col");
    expect(POPUP_BODY_CLASS).toContain("min-h-0");
  });

  it("scrolls the capped card under a finger at any height, so nothing in it is out of reach (KAL-1018)", () => {
    expect(POPUP_CARD_STAGE_CLASS.full).toContain("pointer-coarse:overflow-y-auto");
    expect(POPUP_BODY_CLASS).toContain("pointer-coarse:shrink-0");
  });
});
