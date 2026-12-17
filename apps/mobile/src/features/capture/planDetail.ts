import { turnPoint } from "@/lib/planLayout";

type Size = { width: number; height: number };
export type PlanTransform = { x: number; y: number; scale: number };
export type Detail = Size & { left: number; top: number; pixels: number };

// React Native decodes images for the layout box, before the parent's pinch
// transform. Give it the source pixels, then fit them back into the same page.
export function rasterLayout(frame: Size, source: Size, density: number) {
  const ratio = Math.max(1, Math.min(
    source.width / (density * frame.width), source.height / (density * frame.height),
    4096 / (density * Math.max(frame.width, frame.height)),
    Math.sqrt(8_000_000 / (frame.width * frame.height)) / density,
  ));
  return { width: frame.width * ratio, height: frame.height * ratio, scale: 1 / ratio };
}

// Expand slightly past the visible area so small pans still have a crisp edge.
// Coordinates are relative to the unturned PDF, including for duplicate pages.
export function detailRegion(view: PlanTransform, frame: Size, box: Size, rotation: number, density: number): Detail | null {
  const turned = rotation === 90 || rotation === 270;
  const w = (turned ? frame.height : frame.width) * view.scale;
  const h = (turned ? frame.width : frame.height) * view.scale;
  if (view.scale <= 1.05 || !(w > 0 && h > 0 && box.width > 0 && box.height > 0)) return null;
  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const a = turnPoint(clamp((-view.x - 48) / w), clamp((-view.y - 48) / h), 360 - rotation);
  const b = turnPoint(clamp((box.width - view.x + 48) / w), clamp((box.height - view.y + 48) / h), 360 - rotation);
  const width = Math.abs(b.x - a.x), height = Math.abs(b.y - a.y);
  if (!width || !height) return null;
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), width, height,
    pixels: Math.ceil(frame.width * view.scale * density) };
}

// A JPEG preview is already lossy, and iOS may have decoded it below its
// reported size. Start warming the PDF before a pinch exhausts either size.
// With Thin PDF lines on (`thin`), every view comes from the PDF host, which
// thickens lines in device pixels, so the crop is asked for at screen
// density exactly: no denser, or the thickening would shrink on screen.
export function requestedDetail(detail: Detail, frame: Size, source: Size, density: number, thin = false) {
  if (thin) return detail;
  const decoded = rasterLayout(frame, source, density);
  const basePixels = Math.ceil(Math.min(source.width, decoded.width * density));
  if (detail.pixels < .75 * basePixels) return null;
  // Starting early should never replace a sharper existing preview with
  // fewer pixels. The PDF host caps allocation for the actual crop.
  return { ...detail, pixels: Math.max(detail.pixels, basePixels) };
}

// The previous image includes a 48pt margin. Reuse it for small pans and
// subpixel spring settling, but never reuse an undersampled crop on zoom-in.
export function coversView(tile: Detail, target: Detail, frame: Size, density: number) {
  if (tile.pixels < target.pixels || tile.pixels > target.pixels * 1.5) return false;
  const dx = 32 * density / target.pixels;
  const dy = dx * frame.width / frame.height;
  // At page edges the viewport may use the full crop. Its margin is
  // clipped, so require coverage right through the edge.
  const right = target.left + target.width, bottom = target.top + target.height;
  return tile.left <= (target.left === 0 ? 0 : target.left + dx) &&
    tile.top <= (target.top === 0 ? 0 : target.top + dy) &&
    tile.left + tile.width >= (right >= 1 ? 1 : right - dx) &&
    tile.top + tile.height >= (bottom >= 1 ? 1 : bottom - dy);
}

/**
 * The whole page at rest (no zoom), drawn by the PDF host at screen density,
 * or null to keep the saved picture alone. Asked for when the saved picture
 * is only a thumbnail (a readable first frame, and PDF.js warm for the first
 * pinch), and with Thin PDF lines on (`thin`), which only the host can draw.
 */
export function restDetail(view: PlanTransform, frame: Size, source: Size, density: number, thin = false): Detail | null {
  if (view.scale > 1.05 || !(frame.width > 0 && frame.height > 0)) return null;
  if (!thin && !(source.width > 0 && source.width < frame.width * density)) return null;
  return { left: 0, top: 0, width: 1, height: 1, pixels: Math.ceil(frame.width * density) };
}
