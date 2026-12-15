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
