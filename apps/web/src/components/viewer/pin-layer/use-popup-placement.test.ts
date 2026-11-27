import { computePosition, type Platform } from "@floating-ui/react";
import { describe, expect, it } from "vitest";
import {
  POPUP_OBSTACLE_GAP,
  POPUP_PLACEMENT,
  POPUP_VIEWPORT_MARGIN,
  computePopupBoundaryPadding,
  popupPlacementMiddleware,
  type PopupObstacle,
} from "./use-popup-floating-position";

// The drawing's viewport at a 1440 px desktop window, less the two rails.
const VIEWPORT = { x: 56, y: 40, width: 1328, height: 820 };
const CARD = { width: 320, height: 300 };
const NODE = 22;

type Box = { x: number; y: number; width: number; height: number };

// Only the calls flip(), shift() and offset() make; the rest is never read.
function fakePlatform(
  node: Box,
  viewport: Box = VIEWPORT,
  card: { width: number; height: number } = CARD,
): Platform {
  const platform: Partial<Platform> = {
    getElementRects: async () => ({
      reference: node,
      floating: { x: 0, y: 0, ...card },
    }),
    getClippingRect: async () => viewport,
    getDimensions: async () => ({ width: 8, height: 8 }),
  };
  return platform as Platform;
}

async function place(
  nodeX: number,
  nodeY: number,
  options?: {
    viewport?: Box;
    card?: { width: number; height: number };
    obstacles?: PopupObstacle[];
  },
) {
  const viewport = options?.viewport ?? VIEWPORT;
  const cardSize = options?.card ?? CARD;
  const obstacles = options?.obstacles ?? [];
  const node = { x: nodeX - NODE / 2, y: nodeY - NODE / 2, width: NODE, height: NODE };
  const out = await computePosition(
    {
      getBoundingClientRect: () => ({
        ...node,
        top: node.y,
        left: node.x,
        right: node.x + NODE,
        bottom: node.y + NODE,
      }),
    } as never,
    {} as never,
    {
      placement: POPUP_PLACEMENT,
      middleware: popupPlacementMiddleware({
        gap: 8,
        getObstacles: () => obstacles,
        getViewportRect: () => ({
          left: viewport.x,
          top: viewport.y,
          right: viewport.x + viewport.width,
          bottom: viewport.y + viewport.height,
          width: viewport.width,
          height: viewport.height,
        }),
      }),
      platform: fakePlatform(node, viewport, cardSize),
    },
  );
  const card = {
    left: out.x,
    top: out.y,
    right: out.x + cardSize.width,
    bottom: out.y + cardSize.height,
  };
  const coversNode =
    card.left < node.x + NODE && card.right > node.x && card.top < node.y + NODE && card.bottom > node.y;
  const inside =
    card.left >= viewport.x + POPUP_VIEWPORT_MARGIN - 0.5 &&
    card.right <= viewport.x + viewport.width - POPUP_VIEWPORT_MARGIN + 0.5 &&
    card.top >= viewport.y + POPUP_VIEWPORT_MARGIN - 0.5 &&
    card.bottom <= viewport.y + viewport.height - POPUP_VIEWPORT_MARGIN + 0.5;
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

  it("on a phone, shifts left to stay clear of the right-edge floating tool dock (#413)", async () => {
    const phoneViewport = { x: 0, y: 44, width: 400, height: 582 };
    const phoneCard = { width: 220, height: 220 };
    const rightDock: PopupObstacle = {
      left: 348,
      top: 190,
      right: 388,
      bottom: 430,
      width: 40,
      height: 240,
      side: "right",
    };

    // Node 3 on the right side of the plan at phone width (400px).
    const out = await place(320, 420, {
      viewport: phoneViewport,
      card: phoneCard,
      obstacles: [rightDock],
    });

    expect(out.inside).toBe(true);
    expect(out.coversNode).toBe(false);
    expect(out.card.right).toBeLessThanOrEqual(rightDock.left - POPUP_OBSTACLE_GAP + 0.5);
  });

  it("on a phone, stays clear of a bottom floating tool dock (#413)", async () => {
    const phoneViewport = { x: 0, y: 44, width: 400, height: 582 };
    const phoneCard = { width: 220, height: 200 };
    const bottomDock: PopupObstacle = {
      left: 110,
      top: 566,
      right: 290,
      bottom: 614,
      width: 180,
      height: 48,
      side: "bottom",
    };

    const out = await place(200, 120, {
      viewport: phoneViewport,
      card: phoneCard,
      obstacles: [bottomDock],
    });

    expect(out.inside).toBe(true);
    expect(out.coversNode).toBe(false);
    expect(out.card.bottom).toBeLessThanOrEqual(bottomDock.top - POPUP_OBSTACLE_GAP + 0.5);
  });

  it("stays clear of a left-edge floating tool dock (#413)", async () => {
    const phoneViewport = { x: 0, y: 44, width: 400, height: 582 };
    const phoneCard = { width: 220, height: 220 };
    const leftDock: PopupObstacle = {
      left: 12,
      top: 190,
      right: 52,
      bottom: 430,
      width: 40,
      height: 240,
      side: "left",
    };

    const out = await place(80, 420, {
      viewport: phoneViewport,
      card: phoneCard,
      obstacles: [leftDock],
    });

    expect(out.inside).toBe(true);
    expect(out.coversNode).toBe(false);
    expect(out.card.left).toBeGreaterThanOrEqual(leftDock.right + POPUP_OBSTACLE_GAP - 0.5);
  });

  it("clamps obstacle padding so ultra-narrow viewports never squeeze smaller than the card", () => {
    const padding = computePopupBoundaryPadding({
      viewport: { left: 0, top: 0, right: 250, bottom: 500, width: 250, height: 500 },
      floating: { width: 220, height: 200 },
      obstacles: [
        { left: 200, top: 100, right: 240, bottom: 340, width: 40, height: 240, side: "right" },
      ],
    });

    expect(padding.left + padding.right).toBeLessThanOrEqual(250 - 220);
  });
});
