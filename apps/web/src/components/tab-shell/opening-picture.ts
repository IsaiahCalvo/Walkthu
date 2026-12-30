import { readEngineSession } from "@/components/viewer/survey-engine/engine-session";
import { pageOrderKey } from "@/lib/page-order";
import type { WalkthroughDetails } from "@/lib/walkthroughs";

/**
 * Where the first page's picture may stand while a walk opens. "fit": the walk
 * opens on that page, whole, so the picture stands where the page will. "drawn":
 * it opens on that page at a zoom of its own, so the picture waits until the
 * page is laid out. "no": it opens on another page, or on this one turned.
 */
export type OpeningPicture = "fit" | "drawn" | "no";

/** The part of the frame the picture fills, in px from the opening frame's top left. */
export type PageBox = { left: number; top: number; width: number; height: number };

export function openingPicture(
  walkthroughId: string,
  details?: Pick<WalkthroughDetails, "pageOrder" | "floors"> | null,
): OpeningPicture {
  const saved = readEngineSession(walkthroughId);
  const key = saved?.activePageKey ?? null;
  if (key && !key.endsWith(":0")) return "no";
  const order = details?.pageOrder ?? [];
  const opensOn = key
    ? order.find((page) => `${page.floorId}:${page.pageIndex}` === key)
    : order.find((page) => !page.hidden);
  if (opensOn && (opensOn.hidden || opensOn.pageIndex !== 0 || opensOn.rotation)) return "no";
  if (opensOn && !key) {
    const pictured = details?.floors.find((floor) =>
      floor.floor_assets.some((asset) => asset.id === floor.active_asset_id));
    if (pictured && pictured.id !== opensOn.floorId) return "no";
  }
  return saved && saved.zoomMode !== "fit-page" ? "drawn" : "fit";
}

/** Height over width of each page, in the walk's order, as its saved page pictures tell. */
export function pageShapes(details: Pick<WalkthroughDetails, "pageOrder" | "floors">): number[] {
  const known = new Map<string, number>();
  for (const floor of details.floors) {
    const plan = floor.floor_assets.find((asset) => asset.id === floor.active_asset_id);
    const first = plan?.preview ?? plan;
    if (plan) known.set(pageOrderKey({ floorId: floor.id, pageIndex: 0 }), shapeOf(first) || 0);
    for (const asset of floor.floor_assets) {
      const page = /^page-(\d{1,4})\.jpg$/.exec(asset.original_filename ?? "");
      if (!page || asset.deleted_at || asset.source_asset_id !== floor.active_asset_id) continue;
      known.set(pageOrderKey({ floorId: floor.id, pageIndex: Number(page[1]) - 1 }), shapeOf(asset));
    }
  }
  const usual = [...known.values()].find(Boolean) ?? 1;
  if (!details.pageOrder?.length) return [...known.values()].map((shape) => shape || usual);
  return details.pageOrder.filter((page) => !page.hidden).map((page) => {
    const upright = page.widthPt && page.heightPt
      ? page.heightPt / page.widthPt
      : known.get(pageOrderKey({ floorId: page.floorId, pageIndex: page.sourcePageIndex ?? page.pageIndex })) || usual;
    return page.rotation === 90 || page.rotation === 270 ? 1 / upright : upright;
  });
}

function shapeOf(size?: { width: number | null; height: number | null } | null) {
  return size?.width && size.height ? size.height / size.width : 0;
}

/** A phone's page: 14px from the 36px rail and the edge (the engine's MOBILE_PAD_X). */
const PHONE_LEFT = 50;
const PHONE_SIDES = 64;
/** The row kept for a tool's settings, over a drawing that starts at the top. */
const PHONE_TOOL_ROW = 44;

/**
 * Where a phone's page engine will put the first page: whole, in the middle of
 * the height, or under the tool row when the pages take more than that leaves.
 * `shapes` are pageShapes(), the first page's picture is `width` / `height`.
 */
export function phonePageBox(
  frame: { width: number; height: number },
  picture: { width: number; height: number },
  shapes: readonly number[],
): PageBox {
  const shape = picture.height / picture.width;
  // 12pt between pages (MOBILE_GAP): the picture only knows its shape.
  const gapOf = (wide: number) => (isLetterShape(1 / shape) ? 0.02 : 0.005) * wide;
  const width = Math.min(frame.width - PHONE_SIDES, (frame.height - PHONE_TOOL_ROW) / (shape + 2 * gapOf(1)));
  const gap = gapOf(width);
  const height = width * shape;
  const all = height + shapes.slice(1).reduce((sum, next) => sum + gap + next * width, 0) + 2 * gap;
  return {
    left: PHONE_LEFT + (frame.width - PHONE_SIDES - width) / 2,
    top: gap + Math.max(PHONE_TOOL_ROW, (frame.height - all) / 2),
    width,
    height,
  };
}

/**
 * The engine keeps 16pt over and under a page: 2.5% of the height for a Letter
 * or A4 page, under 1% for a drawing sheet. The picture only knows its shape.
 */
export function isLetterShape(shape: number) {
  const long = shape < 1 ? 1 / shape : shape;
  return Math.abs(long - 11 / 8.5) < 0.01 || Math.abs(long - Math.SQRT2) < 0.01;
}

/** The page most in view, once the page engine has laid its pages out behind the opening frame. */
export function laidOutPageBox(root: HTMLElement): PageBox | null {
  const frame = root.querySelector("[data-bootstrap-preview-shell] [data-opening-frame]")?.getBoundingClientRect();
  if (!frame) return null;
  let best: PageBox | null = null;
  let most = 0;
  for (const page of root.querySelectorAll<HTMLElement>(
    "[data-viewer-content] .survey-pdfjs-page-div",
  )) {
    const box = page.getBoundingClientRect();
    const wide = Math.min(box.right, frame.right) - Math.max(box.left, frame.left);
    const high = Math.min(box.bottom, frame.bottom) - Math.max(box.top, frame.top);
    const seen = Math.max(0, wide) * Math.max(0, high);
    if (seen <= most) continue;
    most = seen;
    best = { left: box.left - frame.left, top: box.top - frame.top, width: box.width, height: box.height };
  }
  return best;
}
