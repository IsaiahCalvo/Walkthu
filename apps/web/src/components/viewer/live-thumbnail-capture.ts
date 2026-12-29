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
  /** The Category's own picture, which stands for the whole Node. */
  picture?: string;
  /** Cut round inside the Node's ring, as against standing alone. */
  pictureInRing?: boolean;
  /** How the Category moves or grows its picture, in the Node's own px. */
  pictureMove?: string;
  sizePx?: number;
  pictureSizePx?: number;
};

export type PageThumbnailParts = {
  page: HTMLElement;
  base: CanvasImageSource | null;
  /** The PDF's own marks as they are now; the page raster leaves them out. */
  pdfMarks?: ReturnType<typeof livePagePdfMarks>;
  strokesSvg: string | null;
  /** The highlights, which the page keeps in a box of their own (stroke-layer/page-tint.tsx). */
  tintsSvg?: string | null;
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

type TextLine = { text: string; x: number; y: number };

/**
 * The lines of a text box as the page breaks and places them, in the box's own
 * units with `y` at the foot of the letters. Measured on a copy laid out flat,
 * so a zoomed or turned page and a turned box change nothing.
 */
function textLines(box: HTMLElement, width: number, height: number) {
  const frame = box.ownerDocument.createElement("div");
  // The viewer's class picks a mark's own font over the app's (globals.css).
  frame.className = "viewer-editorial";
  frame.setAttribute(
    "style",
    `position:fixed;left:0;top:0;width:${width}px;height:${height}px;visibility:hidden;pointer-events:none;contain:strict`,
  );
  const copy = frame.appendChild(box.cloneNode(true) as HTMLElement);
  box.ownerDocument.body.appendChild(frame);
  try {
    const style = getComputedStyle(copy);
    const fontSize = Number.parseFloat(style.fontSize) || 14;
    const at = frame.getBoundingClientRect();
    const range = box.ownerDocument.createRange();
    const lines: (TextLine & { middle: number })[] = [];
    const walker = box.ownerDocument.createTreeWalker(copy, 4 /* SHOW_TEXT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const value = node.textContent ?? "";
      for (let index = 0; index < value.length; ) {
        const letter = String.fromCodePoint(value.codePointAt(index)!);
        range.setStart(node, index);
        range.setEnd(node, index + letter.length);
        index += letter.length;
        const rect = letter === "\n" ? undefined : range.getClientRects?.()[0];
        if (!rect) continue;
        const middle = rect.top + rect.height / 2 - at.top;
        const line = lines.at(-1);
        if (line && Math.abs(line.middle - middle) < fontSize / 2) line.text += letter;
        // Half of the 0.905 above the line less the 0.212 below it (Helvetica, Arial).
        else lines.push({ text: letter, x: rect.left - at.left, y: middle + fontSize * 0.3465, middle });
      }
    }
    return {
      // The box hides what doesn't fit in it.
      lines: lines.filter(({ middle, text }) => middle > 0 && middle < height && text.trim()),
      fontSize,
      look: {
        fill: style.color,
        "font-family": style.fontFamily,
        "font-weight": style.fontWeight,
        "font-style": style.fontStyle,
        "text-decoration": style.textDecorationLine,
        "letter-spacing": style.letterSpacing,
      },
    };
  } finally {
    frame.remove();
  }
}

/** Turns live text boxes into plain SVG text so the picture stays drawable. */
function foreignObjectToText(foreign: Element, doc: Document) {
  const x = Number(foreign.getAttribute("x") ?? 0);
  const y = Number(foreign.getAttribute("y") ?? 0);
  const box = foreign.firstElementChild as HTMLElement | null;
  const text = doc.createElementNS(SVG_NS, "text");
  if (box) {
    const { lines, fontSize, look } = textLines(
      box,
      Number(foreign.getAttribute("width") ?? 0),
      Number(foreign.getAttribute("height") ?? 0),
    );
    text.setAttribute("font-size", String(fontSize));
    for (const [name, value] of Object.entries(look)) if (value && value !== "normal" && value !== "none") text.setAttribute(name, value);
    if (box.style.opacity) text.setAttribute("opacity", box.style.opacity);
    text.setAttribute("style", "white-space:pre");
    for (const line of lines) {
      const span = doc.createElementNS(SVG_NS, "tspan");
      span.setAttribute("x", String(x + line.x));
      span.setAttribute("y", String(y + line.y));
      span.textContent = line.text;
      text.appendChild(span);
    }
  }
  foreign.replaceWith(text);
}

export function serializeStrokeLayer(svg: SVGSVGElement | null) {
  if (!svg) return null;
  const width = svg.clientWidth || svg.getBoundingClientRect().width;
  const height = svg.clientHeight || svg.getBoundingClientRect().height;
  if (!(width > 0) || !(height > 0)) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone
    .querySelectorAll("[data-stroke-selection], [data-stroke-hit-segment], [data-light-ink]")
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
    const picture = pin.querySelector<HTMLImageElement>("img");
    marks.push({
      xPct: local.u,
      yPct: local.v,
      radiusPct: rect.width / 2 / ownSize.width,
      ring: style.borderTopColor || "#2563eb",
      fill: style.backgroundColor || "#ffffff",
      glyph: glyphEl?.textContent?.trim() ?? "",
      glyphColor: glyphEl ? getComputedStyle(glyphEl).color : "#111111",
      ...(picture?.src
        ? {
            picture: picture.src,
            pictureInRing: picture.classList.contains("object-cover"),
            pictureMove: getComputedStyle(picture).transform,
            sizePx: pin.offsetWidth,
            // The ring lies outside a round picture.
            pictureSizePx: pin.clientWidth,
          }
        : {}),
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
    tintsSvg: serializeStrokeLayer(
      document.querySelector<SVGSVGElement>(`[data-page-tint="${cssEscape(pageKey)}"] svg`),
    ),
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
  parts: Pick<PageThumbnailParts, "strokesSvg" | "tintsSvg" | "pdfMarks" | "pins" | "rotation">,
) {
  const pins = parts.pins
    .map(
      (pin) =>
        `${pin.xPct.toFixed(4)},${pin.yPct.toFixed(4)},${pin.ring},${pin.fill},${pin.glyph}${pin.picture ? `,${pin.picture.split("?")[0]},${pin.pictureMove}` : ""}`,
    )
    .join(";");
  const rot = parts.rotation ? `\nrot:${parts.rotation}` : "";
  const pdfMarks = [parts.pdfMarks?.marks, parts.pdfMarks?.fixed]
    .map((page) => (page?.marks.length ? `\npdf:${pdfMarksSignature(page)}` : ""))
    .join("");
  return hashString(`${assetKey}\n${parts.strokesSvg ?? ""}\n${pins}${rot}${pdfMarks}${parts.tintsSvg ? `\ntint:${parts.tintsSvg}` : ""}`);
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

/** The picture's own bytes: the one on the page comes from another address, and would lock the canvas. */
async function loadPinPicture(src: string): Promise<HTMLImageElement | null> {
  // The browser may hold the answer the page got, which has no leave to be read.
  const answer = await fetch(src).catch(() => fetch(src, { cache: "reload" })).catch(() => null);
  if (!answer?.ok) return null;
  const url = URL.createObjectURL(await answer.blob());
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image, () => null).finally(() => URL.revokeObjectURL(url));
}

function drawPin(
  ctx: CanvasRenderingContext2D,
  pin: PinMark,
  picture: HTMLImageElement | null | undefined,
  w: number,
  h: number,
  rotation: ViewRotation,
) {
  // True to scale a pin is ~4 px here; enlarge so it reads on a Home card.
  const r = Math.max(pin.radiusPct * w, 8);
  const x = pin.xPct * w;
  const y = pin.yPct * h;
  const drawPicture = () => {
    if (!picture) return;
    const { naturalWidth, naturalHeight } = picture;
    const grow = (r * 2) / (pin.sizePx || r * 2);
    const size = pin.pictureSizePx || r * 2;
    const fit = size / Math.max(1, Math[pin.pictureInRing ? "min" : "max"](naturalWidth, naturalHeight));
    const move = /^matrix\(([^)]+)\)$/.exec(pin.pictureMove ?? "")?.[1]?.split(",").map(Number);
    ctx.save();
    ctx.translate(x, y);
    if (rotation) ctx.rotate((-rotation * Math.PI) / 180);
    ctx.scale(grow, grow);
    if (pin.pictureInRing) {
      ctx.beginPath();
      ctx.arc(0, 0, size / 2, 0, Math.PI * 2);
      ctx.clip();
    }
    if (move?.length === 6) ctx.transform(...(move as [number, number, number, number, number, number]));
    ctx.drawImage(picture, (-naturalWidth * fit) / 2, (-naturalHeight * fit) / 2, naturalWidth * fit, naturalHeight * fit);
    ctx.restore();
  };
  if (picture && !pin.pictureInRing) return drawPicture();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = pin.fill;
  ctx.fill();
  drawPicture();
  // The ring lies inside the Node's edge, 3 px of its 22.
  const ring = Math.max(1.5, r * 0.27);
  ctx.beginPath();
  ctx.arc(x, y, r - ring / 2, 0, Math.PI * 2);
  ctx.lineWidth = ring;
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
  // The highlights lie under the marks and tint the words, as on the page.
  const pictures = new Map<string, HTMLImageElement | null>();
  const [tints, strokes] = await Promise.all([
    parts.tintsSvg ? loadSvgImage(parts.tintsSvg) : null,
    parts.strokesSvg ? loadSvgImage(parts.strokesSvg) : null,
    ...Array.from(new Set(parts.pins.flatMap((pin) => pin.picture ?? [])), async (src) => {
      pictures.set(src, await loadPinPicture(src));
      return null;
    }),
  ]);
  if (tints) {
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(tints, 0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
  }
  if (strokes) ctx.drawImage(strokes, 0, 0, w, h);
  for (const pin of parts.pins) {
    drawPin(ctx, pin, pin.picture ? pictures.get(pin.picture) : null, w, h, parts.rotation ?? 0);
  }
}

/**
 * Paints a page's marks and Nodes over its picture, which fills the canvas as
 * the viewer turns it. The picture has the form fields as they are filled in
 * now; the ones held here are the file's own and would cover them (KAL-1018).
 */
export async function paintLivePageMarks(ctx: CanvasRenderingContext2D, pageKey: string) {
  const found = findPageThumbnailParts(pageKey);
  if (!found) return;
  const fixed = found.pdfMarks?.fixed;
  const parts = fixed
    ? { ...found, pdfMarks: { ...found.pdfMarks, fixed: { ...fixed, marks: fixed.marks.filter((mark) => !/^widget$/i.test(mark.subtype)) } } }
    : found;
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
