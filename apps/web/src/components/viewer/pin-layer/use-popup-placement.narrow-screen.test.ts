import { computePosition, type Platform } from "@floating-ui/react";
import { describe, expect, it } from "vitest";
import {
  POPUP_MAX_WIDTH_VAR,
  POPUP_MIN_MAX_WIDTH,
  POPUP_PLACEMENT,
  POPUP_VIEWPORT_MARGIN,
  popupPlacementMiddleware,
} from "./use-popup-floating-position";
import { POPUP_CARD_STAGE_CLASS } from "./popup-styles";

type Box = { x: number; y: number; width: number; height: number };

// Grok's #1097: a 320x568 screen. The drawing's viewport runs under the 44px
// left rail to the right edge; the tool options row lies over its top and the
// card is taller than the room above or below the node.
const VIEWPORT: Box = { x: 0, y: 140, width: 320, height: 380 };
const SUBROW = { left: 0, top: 140, right: 320, bottom: 188, width: 320, height: 48, side: "top" as const };
const CARD = { width: 220, height: 330 };
const NODE = 22;

function fakePlatform(node: Box): Platform {
  return {
    getElementRects: async () => ({ reference: node, floating: { x: 0, y: 0, ...CARD } }),
    getClippingRect: async () => VIEWPORT,
    getDimensions: async () => ({ width: 8, height: 8 }),
  } as Partial<Platform> as Platform;
}

async function place(nodeX: number, nodeY: number) {
  const props = new Map<string, string>();
  const floating = { style: { setProperty: (k: string, v: string) => props.set(k, v) } };
  const node = { x: nodeX, y: nodeY, width: NODE, height: NODE };
  const result = await computePosition(
    { getBoundingClientRect: () => ({ ...node, top: node.y, left: node.x, right: node.x + NODE, bottom: node.y + NODE }) } as never,
    floating as never,
    {
      placement: POPUP_PLACEMENT,
      middleware: popupPlacementMiddleware({
        gap: 8,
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
  return { result, cap: Number.parseInt(props.get(POPUP_MAX_WIDTH_VAR) ?? "NaN", 10) };
}

describe("Node pop-up on a narrow screen (#1097)", () => {
  it("narrows to the room beside the node, so its right edge stays on screen", async () => {
    const { result, cap } = await place(100, 330);
    expect(result.placement).toBe("right");
    expect(Number.isFinite(cap)).toBe(true);
    // From the card's left edge to the screen's right margin.
    expect(result.x + cap).toBeLessThanOrEqual(VIEWPORT.x + VIEWPORT.width - POPUP_VIEWPORT_MARGIN + 1);
    expect(cap).toBeGreaterThanOrEqual(POPUP_MIN_MAX_WIDTH);
  });

  it("leaves the full width alone where there is room", async () => {
    const { cap } = await place(150, 480);
    expect(cap).toBeGreaterThanOrEqual(CARD.width);
  });

  it("lets the card's width follow the cap", () => {
    expect(POPUP_CARD_STAGE_CLASS.full).toContain("max-w-[var(--popup-max-w,none)]");
    expect(POPUP_CARD_STAGE_CLASS["compact-mid"]).toContain("max-w-[var(--popup-max-w,none)]");
  });
});
