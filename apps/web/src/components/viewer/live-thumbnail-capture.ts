import {
  clientPointToLocalFraction,
  isQuarterTurn,
  unturnedScreenSize,
  viewRotationOf,
  type ViewRotation,
} from "./page-view-rotation";
import { livePagePdfMarks, paintPagePdfMarks, pdfMarksSignature } from "./pdf-marks-picture";

/**
 * Draws one viewer page, with its drawings and nodes, into a small picture
 * for the Home card. It reuses what the viewer already painted: the page
 * raster canvas, the stroke layer's SVG and the pin elements. Nothing is
 * downloaded or rendered again.
 */

/** Longest side of the stored picture; 2x the Home card at its largest. */
export const LIVE_THUMBNAIL_MAX_SIDE_PX = 720;
const WEBP_QUALITY = 0.8;
const SVG_NS = "http://www.w3.org/2000/svg";

export type PinMark = {
  xPct: number;
  yPct: number;
  radiusPct: number;
  ring: string;
  fill: string;
  glyph: string;
  glyphColor: string;
};

export type PageThumbnailParts = {
  page: HTMLElement;
  base: CanvasImageSource | null;
  /** The PDF's own marks as they are now; the page raster leaves them out. */
  pdfMarks?: ReturnType<typeof livePagePdfMarks>;
  strokesSvg: string | null;
  pins: PinMark[];
  width: number;
  height: number;
  rotation?: ViewRotation;
};

function cssEscape(value: string) {
  return typeof CSS !== "undefined" && CSS.escape
    ? CSS.escape(value)
    : value.replace(/["\\]/g, "\\$&");
}

function findBaseRaster(page: HTMLElement): CanvasImageSource | null {
  const sharp = page.querySelector<HTMLCanvasElement>(
    "[data-pdf-sharp-page-bitmap] canvas",
  );
  if (sharp && sharp.width > 0 && sharp.height > 0) return sharp;
  const base = page.querySelector<HTMLCanvasElement>(".react-pdf__Page canvas");
  if (base && base.width > 0 && base.height > 0) return base;
  // Survey's page engine (KAL-953): the page box sits over the engine's page
  // canvas. That canvas is drawn turned, so it stands in for an upright page only.
  if (page.hasAttribute("data-survey-engine-page") && !page.dataset.viewRotation) {
    const engine = page
      .closest(".survey-pdfjs-page-div")
      ?.querySelector<HTMLCanvasElement>("canvas.survey-pdfjs-page-canvas");
    if (engine && engine.width > 0 && engine.height > 0) return engine;
  }
  const image = page.querySelector<HTMLImageElement>("img");
  if (image && image.complete && image.naturalWidth > 0) return image;
  return null;
}

/** Turns live text boxes into plain SVG text so the picture stays drawable. */
function foreignObjectToText(foreign: Element, doc: Document) {
  const x = Number(foreign.getAttribute("x") ?? 0);
  const y = Number(foreign.getAttribute("y") ?? 0);
  const box = foreign.firstElementChild as HTMLElement | null;
  const value = foreign.textContent ?? "";
  const fontSize = Number.parseFloat(box?.style.fontSize ?? "") || 14;
  const text = doc.createElementNS(SVG_NS, "text");
  text.setAttribute("x", String(x + 2));
  text.setAttribute("font-family", "Helvetica, Arial, sans-serif");
  text.setAttribute("font-size", String(fontSize));
  text.setAttribute("fill", box?.style.color || "#111111");
  if (box?.style.opacity) text.setAttribute("fill-opacity", box.style.opacity);
  value.split("\n").forEach((line, index) => {
    const span = doc.createElementNS(SVG_NS, "tspan");
    span.setAttribute("x", String(x + 2));
    span.setAttribute("y", String(y + fontSize * (1 + index * 1.25)));
    span.textContent = line;
    text.appendChild(span);
  });
  foreign.replaceWith(text);
}

export function serializeStrokeLayer(svg: SVGSVGElement | null) {
  if (!svg) return null;
  const width = svg.clientWidth || svg.getBoundingClientRect().width;
  const height = svg.clientHeight || svg.getBoundingClientRect().height;
  if (!(width > 0) || !(height > 0)) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone
    .querySelectorAll("[data-stroke-selection], [data-stroke-hit-segment]")
    .forEach((node) => node.remove());
  clone.querySelectorAll("foreignObject").forEach((foreign) => {
    // An open text editor is a draft, not saved markup.
    if (foreign.querySelector("textarea, input")) foreign.remove();
    else foreignObjectToText(foreign, svg.ownerDocument);
  });
  if (!clone.querySelector("path, text, rect, line, ellipse, polyline, polygon")) {
    return "";
  }
  clone.removeAttribute("style");
  clone.removeAttribute("class");
  clone.setAttribute("xmlns", SVG_NS);
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.setAttribute("viewBox", `0 0 ${width} ${height}`);
  return new XMLSerializer().serializeToString(clone);
}

export function collectPinMarks(page: HTMLElement): PinMark[] {
  const pageRect = page.getBoundingClientRect();
  if (!(pageRect.width > 0) || !(pageRect.height > 0)) return [];
  // Only this page's own Nodes (they are portalled into the page). Another
  // walk open in a hidden tab can have Nodes at the same screen spot (#1005).
  const pins = page.querySelectorAll<HTMLElement>('[data-pin-id][role="button"]');
  const marks: PinMark[] = [];
  pins.forEach((pin) => {
    const rect = pin.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (
      cx < pageRect.left ||
      cx > pageRect.right ||
      cy < pageRect.top ||
      cy > pageRect.bottom
    ) {
      return;
    }
    // Thumbnails are drawn upright; a turned page's own box is the frame.
    const local = clientPointToLocalFraction(pageRect, cx, cy, viewRotationOf(page));
    const ownSize = unturnedScreenSize(pageRect, viewRotationOf(page));
    const style = getComputedStyle(pin);
    const glyphEl = pin.querySelector<HTMLElement>("span[aria-hidden='true'].font-mono");
    marks.push({
      xPct: local.u,
      yPct: local.v,
      radiusPct: rect.width / 2 / ownSize.width,
      ring: style.borderTopColor || "#2563eb",
      fill: style.backgroundColor || "#ffffff",
      glyph: glyphEl?.textContent?.trim() ?? "",
      glyphColor: glyphEl ? getComputedStyle(glyphEl).color : "#111111",
    });
  });
  return marks;
}

export function findPageThumbnailParts(pageKey: string): PageThumbnailParts | null {
  if (typeof document === "undefined") return null;
  const page = document.querySelector<HTMLElement>(
    `[data-page-key="${cssEscape(pageKey)}"]`,
  );
  if (!page) return null;
  const width = page.offsetWidth;
  const height = page.offsetHeight;
  if (!(width > 0) || !(height > 0)) return null;
  const svg = document.querySelector<SVGSVGElement>(
    `[data-stroke-layer-page="${cssEscape(pageKey)}"]`,
  );
  return {
    page,
    base: findBaseRaster(page),
    pdfMarks: livePagePdfMarks(pageKey),
    strokesSvg: serializeStrokeLayer(svg),
    pins: collectPinMarks(page),
    width,
    height,
    rotation: viewRotationOf(page),
  };
}

/** FNV-1a; deterministic and cheap, not a security hash. */
export function hashString(value: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function pageThumbnailSignature(
  assetKey: string,
  parts: Pick<PageThumbnailParts, "strokesSvg" | "pdfMarks" | "pins" | "rotation">,
) {
  const pins = parts.pins
    .map(
      (pin) =>
        `${pin.xPct.toFixed(4)},${pin.yPct.toFixed(4)},${pin.ring},${pin.fill},${pin.glyph}`,
    )
    .join(";");
  const rot = parts.rotation ? `\nrot:${parts.rotation}` : "";
  const pdfMarks = [parts.pdfMarks?.marks, parts.pdfMarks?.fixed]
    .map((page) => (page?.marks.length ? `\npdf:${pdfMarksSignature(page)}` : ""))
    .join("");
  return hashString(`${assetKey}\n${parts.strokesSvg ?? ""}\n${pins}${rot}${pdfMarks}`);
}

function loadSvgImage(svg: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    image.src = url;
  });
}

function drawPin(
  ctx: CanvasRenderingContext2D,
  pin: PinMark,
  w: number,
  h: number,
  rotation: ViewRotation,
) {
  // True to scale a pin is ~4 px here; enlarge so it reads on a Home card.
  const r = Math.max(pin.radiusPct * w, 8);
  const x = pin.xPct * w;
  const y = pin.yPct * h;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = pin.fill;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.22);
  ctx.strokeStyle = pin.ring;
  ctx.stroke();
  if (pin.glyph) {
    ctx.save();
    ctx.translate(x, y);
    if (rotation) ctx.rotate((-rotation * Math.PI) / 180);
    ctx.fillStyle = pin.glyphColor;
    ctx.font = `bold ${Math.round(r * 1.05)}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pin.glyph.slice(0, 2), 0, r * 0.04);
    ctx.restore();
  }
}

/** Turns the canvas so the page's own upright frame lands on a turned `outW` by `outH` picture. */
function turnTo(ctx: CanvasRenderingContext2D, rotation: ViewRotation, outW: number, outH: number) {
  if (rotation === 90) {
    ctx.translate(outW, 0);
    ctx.rotate(Math.PI / 2);
  } else if (rotation === 180) {
    ctx.translate(outW, outH);
    ctx.rotate(Math.PI);
  } else if (rotation === 270) {
    ctx.translate(0, outH);
    ctx.rotate((Math.PI * 3) / 2);
  }
}

/** The page's marks and Nodes, `w` by `h` px, over what the canvas holds. */
async function paintMarks(ctx: CanvasRenderingContext2D, parts: PageThumbnailParts, w: number, h: number) {
  // Before the first wait: the viewer lets the marks' pictures go as it closes.
  for (const page of [parts.pdfMarks?.marks, parts.pdfMarks?.fixed]) {
    if (page) paintPagePdfMarks(ctx, page, w, h);
  }
  if (parts.strokesSvg) {
    const strokes = await loadSvgImage(parts.strokesSvg);
    if (strokes) ctx.drawImage(strokes, 0, 0, w, h);
  }
  for (const pin of parts.pins) drawPin(ctx, pin, w, h, parts.rotation ?? 0);
}

/** Paints a page's marks and Nodes over its picture, which fills the canvas as the viewer turns it. */
export async function paintLivePageMarks(ctx: CanvasRenderingContext2D, pageKey: string) {
  const parts = findPageThumbnailParts(pageKey);
  if (!parts) return;
  const { width, height } = ctx.canvas;
  const quarter = isQuarterTurn(parts.rotation ?? 0);
  ctx.save();
  turnTo(ctx, parts.rotation ?? 0, width, height);
  await paintMarks(ctx, parts, quarter ? height : width, quarter ? width : height);
  ctx.restore();
}

/** Returns a WebP (or JPEG) data URL, or null when the page is not drawable. */
export async function drawPageThumbnail(parts: PageThumbnailParts) {
  if (!parts.base) return null;
  const rotation: ViewRotation = parts.rotation ?? 0;
  const scale = LIVE_THUMBNAIL_MAX_SIDE_PX / Math.max(parts.width, parts.height);
  const rawW = Math.max(1, Math.round(parts.width * scale));
  const rawH = Math.max(1, Math.round(parts.height * scale));
  const quarter = isQuarterTurn(rotation);
  const outW = quarter ? rawH : rawW;
  const outH = quarter ? rawW : rawH;
  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  try {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    turnTo(ctx, rotation, outW, outH);
    ctx.drawImage(parts.base, 0, 0, rawW, rawH);
    await paintMarks(ctx, parts, rawW, rawH);
    ctx.restore();
    let src = canvas.toDataURL("image/webp", WEBP_QUALITY);
    if (!src.startsWith("data:image/webp")) {
      src = canvas.toDataURL("image/jpeg", WEBP_QUALITY);
    }
    return { src, width: outW, height: outH, rotation };
  } catch {
    // A cross-origin image tainted the canvas; keep the server preview.
    return null;
  } finally {
    // Free the backing store now instead of at GC (mobile memory budgets).
    canvas.width = 0;
    canvas.height = 0;
  }
}
