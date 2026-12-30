// Images on a page (Nightly, flag "insert-image"), after Survey's
// utils/insertedImage.js and components/InsertImage.jsx. A picture from a
// file or the clipboard lands as a rect mark carrying stroke.image, so it
// saves offline, syncs, moves, resizes, turns, undoes and exports like any
// other mark. The picture is kept inside the mark as a data URL, shrunk so
// one mark stays well under the save limit.

import { drawablePhoto, holdPicture, openPicture } from "@/lib/heic-photo";

/** Longer side, in pixels, a picture is shrunk to. */
export const INSERTED_IMAGE_MAX_PX = 1600;
/** Largest data URL kept, in characters (the save limit is 512 KB a batch). */
export const INSERTED_IMAGE_MAX_CHARS = 360_000;
/** It lands at its own size (96 px to the inch) but no bigger than this, in pt. */
export const INSERTED_IMAGE_MAX_PT = 240;
/** Nor bigger than this share of the page on either side. */
const MAX_PAGE_SHARE = 0.6;

export const IMAGE_SRC_PATTERN = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

export type StrokeImage = { src: string; width: number; height: number };

export function isStrokeImage(value: unknown): value is StrokeImage {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  const keys = Object.keys(v);
  return (
    keys.length === 3 &&
    keys.every((k) => k === "src" || k === "width" || k === "height") &&
    typeof v.src === "string" &&
    v.src.length <= INSERTED_IMAGE_MAX_CHARS &&
    IMAGE_SRC_PATTERN.test(v.src) &&
    Number.isInteger(v.width) &&
    Number.isInteger(v.height) &&
    (v.width as number) >= 1 &&
    (v.width as number) <= INSERTED_IMAGE_MAX_PX &&
    (v.height as number) >= 1 &&
    (v.height as number) <= INSERTED_IMAGE_MAX_PX
  );
}

/** Pixel size to draw a w x h picture at, inside maxPx on its longer side. */
export function fitPixels(w: number, h: number, maxPx = INSERTED_IMAGE_MAX_PX) {
  const W = Math.max(1, Math.round(Number(w) || 1));
  const H = Math.max(1, Math.round(Number(h) || 1));
  const k = Math.min(1, maxPx / Math.max(W, H));
  return { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) };
}

/** Page size (pt) a w x h pixel picture lands at. */
export function landingSize(w: number, h: number, maxPt = INSERTED_IMAGE_MAX_PT) {
  const ptW = (Number(w) || 1) * 0.75;
  const ptH = (Number(h) || 1) * 0.75;
  const k = Math.min(1, maxPt / Math.max(ptW, ptH));
  return { width: ptW * k, height: ptH * k };
}

type Point = { xPct: number; yPct: number };

/**
 * The image mark, centred on `center` and kept on the page. Its ring runs
 * top-left, top-right, bottom-right, bottom-left, like every rect.
 */
export function imageStroke({
  image,
  center,
  pageSizePt,
}: {
  image: StrokeImage;
  center: Point;
  pageSizePt: { width: number; height: number };
}) {
  if (!isStrokeImage(image) || !(pageSizePt.width > 0) || !(pageSizePt.height > 0)) return null;
  const size = landingSize(image.width, image.height);
  const k = Math.min(
    1,
    (pageSizePt.width * MAX_PAGE_SHARE) / size.width,
    (pageSizePt.height * MAX_PAGE_SHARE) / size.height,
  );
  const widthPct = (size.width * k) / pageSizePt.width;
  const heightPct = (size.height * k) / pageSizePt.height;
  const left = Math.min(Math.max(center.xPct - widthPct / 2, 0), 1 - widthPct);
  const top = Math.min(Math.max(center.yPct - heightPct / 2, 0), 1 - heightPct);
  const points: Point[] = [
    { xPct: left, yPct: top },
    { xPct: left + widthPct, yPct: top },
    { xPct: left + widthPct, yPct: top + heightPct },
    { xPct: left, yPct: top + heightPct },
    { xPct: left, yPct: top },
  ];
  return {
    points,
    geometry: { type: "centerline" as const, segments: [points] },
    color: "#000000",
    opacity: 1,
    widthPx: 1,
    shape: { kind: "rect" as const },
    image: { src: image.src, width: image.width, height: image.height },
  };
}

/**
 * The SVG matrix that maps a 1 x 1 picture onto a ring given in page pixels:
 * its top-left corner, top edge and left edge follow points 0, 1 and 3, so
 * a moved, stretched or turned mark carries its picture with it.
 */
export function imageMatrix(ring: readonly Point[], pageWidth: number, pageHeight: number): string | null {
  const [p0, p1, , p3] = ring;
  if (!p0 || !p1 || !p3) return null;
  const a = (p1.xPct - p0.xPct) * pageWidth;
  const b = (p1.yPct - p0.yPct) * pageHeight;
  const c = (p3.xPct - p0.xPct) * pageWidth;
  const d = (p3.yPct - p0.yPct) * pageHeight;
  const e = p0.xPct * pageWidth;
  const f = p0.yPct * pageHeight;
  if (![a, b, c, d, e, f].every(Number.isFinite) || Math.abs(a * d - b * c) < 1e-9) return null;
  return `matrix(${a} ${b} ${c} ${d} ${e} ${f})`;
}

/** Image bytes and kind from the mark's data URL, for the PDF export. */
export function imageBytes(src: string): { kind: "png" | "jpeg"; bytes: Uint8Array } | null {
  const match = /^data:image\/(png|jpeg);base64,(.+)$/.exec(src);
  if (!match) return null;
  try {
    const binary = atob(match[2]!);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return { kind: match[1] as "png" | "jpeg", bytes };
  } catch {
    return null;
  }
}

/** An iPhone's HEIC as a JPEG, and any picture by its content, not its name. */
function drawable(file: Blob): Promise<File> {
  return drawablePhoto(file instanceof File ? file : new File([file], "picture", { type: file.type }));
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await openPicture(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch (error) {
      // An <img> reads an SVG, which createImageBitmap can't. Of a photo that is
      // cut short or damaged it would show the part there is, and grey.
      if (!/svg/i.test(file.type || "")) throw error;
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture as a PNG with its see-through parts, no bigger than `maxPx` on its longer side. */
export async function pictureToPng(file: Blob, maxPx: number): Promise<StrokeImage | null> {
  const picture = await decode(await drawable(file));
  try {
    const size = fitPixels(picture.width, picture.height, maxPx);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(picture.source, 0, 0, size.width, size.height);
    return { src: canvas.toDataURL("image/png"), ...size };
  } finally {
    picture.close?.();
  }
}

/** The picture as a PNG (kept for PNGs, which may be see-through) or JPEG, within the caps. */
export async function imageFileToStrokeImage(picked: Blob): Promise<StrokeImage | null> {
  const file = await drawable(await holdPicture(picked));
  if (!/^image\//i.test(file.type || "")) return null;
  const picture = await decode(file);
  let size = fitPixels(picture.width, picture.height);
  const canvas = document.createElement("canvas");
  const draw = (fill: boolean) => {
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    if (fill) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, size.width, size.height);
    }
    ctx.drawImage(picture.source, 0, 0, size.width, size.height);
    return true;
  };
  const kept = (src: string) =>
    src.length <= INSERTED_IMAGE_MAX_CHARS && IMAGE_SRC_PATTERN.test(src)
      ? { src, width: size.width, height: size.height }
      : null;
  try {
    if (/png|gif|webp/i.test(file.type || "") && draw(false)) {
      const png = kept(canvas.toDataURL("image/png"));
      if (png) return png;
    }
    for (let tries = 0; tries < 8; tries += 1) {
      if (!draw(true)) return null;
      for (const quality of [0.85, 0.72, 0.6]) {
        const jpeg = kept(canvas.toDataURL("image/jpeg", quality));
        if (jpeg) return jpeg;
      }
      size = { width: Math.max(1, Math.round(size.width * 0.75)), height: Math.max(1, Math.round(size.height * 0.75)) };
    }
    return null;
  } finally {
    picture.close?.();
  }
}

// The toolbar's Image button and a paste both ask the stroke layer to place
// a picture: at the pointer when it is over a page, else mid-view.
export const INSERT_IMAGE_EVENT = "walkthru:insert-image";
export type InsertImageRequest = {
  walkthroughId: string;
  file: Blob;
  at?: { clientX: number; clientY: number } | null;
  /** The picture goes on the pointer, and lands where the page is pressed. */
  aim?: boolean;
};

/**
 * Only a mouse (or trackpad) as the main pointer aims: the picture waits on it for a click.
 * On a phone or tablet it lands mid-page at once. "Has a pen" is no answer: on a phone with
 * one, nothing showed after a photo was taken or picked (KAL-1018).
 */
function canAim(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/** The stroke layer of the walk on screen says which page takes a picture at a point. */
export type PagePictureTaker = { walkthroughId: string; pageAt: (clientX: number, clientY: number) => Element | null };
let pictureTaker: PagePictureTaker | null = null;

export function takePagePictures(taker: PagePictureTaker): () => void {
  pictureTaker = taker;
  return () => {
    if (pictureTaker === taker) pictureTaker = null;
  };
}

/** The page under a point that a picture can go on; none on a walk you can only view. */
export function pageForPicture(clientX: number, clientY: number): Element | null {
  return pictureTaker?.pageAt(clientX, clientY) ?? null;
}

const DROP_STEP_PX = 24;

/** Pictures dropped on a page land where they were let go; several step down and right. */
export function dropPicturesOnPage(files: readonly File[], at: { clientX: number; clientY: number }) {
  const taker = pictureTaker;
  if (!taker) return;
  files.forEach((file, index) => {
    const step = { clientX: at.clientX + index * DROP_STEP_PX, clientY: at.clientY + index * DROP_STEP_PX };
    // A step past the page's edge goes back to the spot itself.
    requestInsertImage({ walkthroughId: taker.walkthroughId, file, at: taker.pageAt(step.clientX, step.clientY) ? step : at });
  });
}

export function requestInsertImage(request: InsertImageRequest) {
  window.dispatchEvent(new CustomEvent<InsertImageRequest>(INSERT_IMAGE_EVENT, { detail: request }));
}

/**
 * Opens the file picker, or with `camera` the device's own camera; the picture
 * goes to the stroke layer. `onPicked` runs once there is a file, not when the
 * picker is cancelled, and hears whether the picture waits on the pointer.
 */
export function pickImageToInsert(
  walkthroughId: string,
  onPicked?: (aim: boolean) => void,
  { camera = false }: { camera?: boolean } = {},
) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = camera ? "image/*" : "image/png,image/jpeg,image/gif,image/webp,image/heic,image/heif,.heic,.heif";
  if (camera) input.setAttribute("capture", "environment");
  input.style.display = "none";
  input.addEventListener(
    "change",
    () => {
      const file = input.files?.[0];
      input.remove();
      if (!file) return;
      const aim = canAim();
      onPicked?.(aim);
      requestInsertImage({ walkthroughId, file, aim });
    },
    { once: true },
  );
  document.body.appendChild(input);
  input.click();
}
