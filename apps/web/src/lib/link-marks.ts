import type { LinkRect, LinkStyle, MarkLink } from "./survey-tool-marks";

/**
 * A mark made with the Hyperlink tool: a rectangle that opens a website, a
 * page or a part of a page. The look is Survey's (linkMarkPaint.js): a
 * see-through blue fill on screen, and the border its style asks for.
 */
export const LINK_FILL = { fillColor: "#0078d7", fillOpacity: 0.3 } as const;
export const LINK_BORDER_PT = 3;

type LinkStroke = { link?: MarkLink; widthPx: number };

/** A link put on words: its line lies under them and it has no fill (Survey's text link). */
export const isTextLink = (stroke: { link?: MarkLink; shape?: { fillOpacity?: number } }): boolean =>
  stroke.link?.style === "underline" && stroke.shape?.fillOpacity === 0;

/** What the border draws; null for a mark that is no link. */
export function linkBorder(stroke: LinkStroke): { style: LinkStyle; dash?: string } | null {
  if (!stroke.link) return null;
  const style = stroke.link.style ?? "box";
  // Survey's dash follows the line's width.
  return style === "dashed" ? { style, dash: `${stroke.widthPx * 4} ${stroke.widthPx * 2}` } : { style };
}

/** The bottom edge of a link's box, which its Underline style draws. */
export const linkUnderline = <P>(ring: readonly P[]): readonly [P, P] | null =>
  ring.length >= 4 ? [ring[3]!, ring[2]!] : null;

/** Where a link goes, in Survey's terms: pages by number, areas in page points. */
export type NumberedLink =
  | { kind: "url"; href: string }
  | { kind: "page"; page: number }
  | { kind: "area"; page: number; rect: LinkRect };

export type LinkPages = {
  /** 0 when the page is not in this document. */
  numberOf: (floorId: string, pageIndex: number) => number;
  placeAt: (page: number) => { floorId: string; pageIndex: number } | null;
  sizeOf: (page: number) => { width: number; height: number } | null;
};

export function numberedLink(link: MarkLink, pages: LinkPages): NumberedLink | null {
  if (link.kind === "url") return { kind: "url", href: link.href };
  const page = pages.numberOf(link.floorId, link.pageIndex);
  if (!page) return null;
  if (link.kind === "page") return { kind: "page", page };
  const size = pages.sizeOf(page) ?? { width: 612, height: 792 };
  const { x, y, width, height } = link.rect;
  return {
    kind: "area",
    page,
    rect: { x: x * size.width, y: y * size.height, width: width * size.width, height: height * size.height },
  };
}

const share = (value: number, whole: number) => Math.min(1, Math.max(0, value / whole));

export function savedLink(link: NumberedLink, style: LinkStyle | undefined, pages: LinkPages): MarkLink | null {
  const look = style && style !== "box" ? { style } : {};
  if (link.kind === "url") return { kind: "url", href: link.href, ...look };
  const place = pages.placeAt(link.page);
  if (!place) return null;
  if (link.kind === "page") return { kind: "page", ...place, ...look };
  const size = pages.sizeOf(link.page);
  if (!size) return null;
  const x = share(link.rect.x, size.width);
  const y = share(link.rect.y, size.height);
  const rect = {
    x,
    y,
    width: Math.min(1 - x, share(link.rect.width, size.width)),
    height: Math.min(1 - y, share(link.rect.height, size.height)),
  };
  return rect.width > 0 && rect.height > 0 ? { kind: "area", ...place, rect, ...look } : null;
}
