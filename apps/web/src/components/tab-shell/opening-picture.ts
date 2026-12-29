import { readEngineSession } from "@/components/viewer/survey-engine/engine-session";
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
