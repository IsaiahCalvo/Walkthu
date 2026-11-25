import { computePosition, type Platform } from "@floating-ui/react";
import { describe, expect, it } from "vitest";
import {
  POPUP_PLACEMENT,
  POPUP_VIEWPORT_MARGIN,
  popupPlacementMiddleware,
} from "./use-popup-floating-position";

// The drawing's viewport at a 1440 px desktop window, less the two rails.
const VIEWPORT = { x: 56, y: 40, width: 1328, height: 820 };
const CARD = { width: 320, height: 300 };
const NODE = 22;

type Box = { x: number; y: number; width: number; height: number };

// Only the calls flip(), shift() and offset() make; the rest is never read.
function fakePlatform(node: Box): Platform {
  const platform: Partial<Platform> = {
    getElementRects: async () => ({
      reference: node,
      floating: { x: 0, y: 0, ...CARD },
    }),
    getClippingRect: async () => VIEWPORT,
    getDimensions: async () => ({ width: 8, height: 8 }),
  };
  return platform as Platform;
}

async function place(nodeX: number, nodeY: number) {
  const node = { x: nodeX - NODE / 2, y: nodeY - NODE / 2, width: NODE, height: NODE };
  const out = await computePosition(
    { getBoundingClientRect: () => ({ ...node, top: node.y, left: node.x, right: node.x + NODE, bottom: node.y + NODE }) } as never,
    {} as never,
    { placement: POPUP_PLACEMENT, middleware: popupPlacementMiddleware({ gap: 8 }), platform: fakePlatform(node) },
  );
  const card = { left: out.x, top: out.y, right: out.x + CARD.width, bottom: out.y + CARD.height };
  const coversNode =
    card.left < node.x + NODE && card.right > node.x && card.top < node.y + NODE && card.bottom > node.y;
  const inside =
    card.left >= VIEWPORT.x + POPUP_VIEWPORT_MARGIN - 0.5 &&
    card.right <= VIEWPORT.x + VIEWPORT.width - POPUP_VIEWPORT_MARGIN + 0.5 &&
    card.top >= VIEWPORT.y + POPUP_VIEWPORT_MARGIN - 0.5 &&
    card.bottom <= VIEWPORT.y + VIEWPORT.height - POPUP_VIEWPORT_MARGIN + 0.5;
  return { placement: out.placement, card, coversNode, inside };
}

describe("node pop-up placement (Survey's quick bar rule)", () => {
  it("sits above the node, centred, when there is room", async () => {
    const out = await place(700, 600);
    expect(out.placement).toBe("top");
    expect(out.card.left + CARD.width / 2).toBeCloseTo(700, 0);
    expect(out.coversNode).toBe(false);
  });

  it("drops below when there is no room above", async () => {
    const out = await place(700, 120);
    expect(out.placement).toBe("bottom");
    expect(out.coversNode).toBe(false);
    expect(out.inside).toBe(true);
  });

  it("goes beside the node when neither above nor below fits", async () => {
    // A card taller than the room above and below the node (700 of 820).
    const squeezed = await (async () => {
      const node = { x: 289, y: 439, width: NODE, height: NODE };
      const tall = { x: 0, y: 0, width: 320, height: 700 };
      const res = await computePosition(
        { getBoundingClientRect: () => ({ ...node, top: node.y, left: node.x, right: node.x + NODE, bottom: node.y + NODE }) } as never,
        {} as never,
        {
          placement: POPUP_PLACEMENT,
          middleware: popupPlacementMiddleware({ gap: 8 }),
          platform: { ...fakePlatform(node), getElementRects: async () => ({ reference: node, floating: tall }) },
        },
      );
      return res;
    })();
    expect(squeezed.placement).toBe("right");
    expect(squeezed.x).toBeGreaterThanOrEqual(289 + NODE);
  });

  it("slides along its side to stay inside the viewport, never over the node", async () => {
    const nearLeftEdge = await place(90, 600);
    expect(nearLeftEdge.placement).toBe("top");
    expect(nearLeftEdge.inside).toBe(true);
    expect(nearLeftEdge.coversNode).toBe(false);
    const nearRightEdge = await place(1370, 600);
    expect(nearRightEdge.inside).toBe(true);
    expect(nearRightEdge.coversNode).toBe(false);
  });
});
