import { normalizeThinLines, THIN_LINE_LEVELS, type ThinLinesLevel } from "./components/viewer/thin-lines";

// Survey's Thin PDF lines for the phone app (KAL-951). The phone's plan has no
// SVG filters, so the PDF host thickens lines in the page pictures it draws
// for the phone, with the same sum as Survey's filter (src/utils/thinLines.js
// there; thin-lines.ts here): feMorphology erode, each pixel takes the
// darkest of its neighbours, sized in device pixels, and Thin and Thick show
// half of one size over the other (feComposite arithmetic). Only the PDF's own
// drawing: the host runs this before it draws anything else on the picture.

/** One erode step, radius 1, in place: each colour channel the least of its 3x3 neighbours. */
function erodeOnce(data: Uint8ClampedArray, width: number, height: number, across: Uint8ClampedArray) {
  // A square min is two line mins: across into `across`, then down back into `data`.
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    const base = y * stride;
    for (let x = 0; x < width; x++) {
      const i = base + x * 4;
      const l = x > 0 ? i - 4 : i, r = x < width - 1 ? i + 4 : i;
      across[i] = Math.min(data[l], data[i], data[r]);
      across[i + 1] = Math.min(data[l + 1], data[i + 1], data[r + 1]);
      across[i + 2] = Math.min(data[l + 2], data[i + 2], data[r + 2]);
    }
  }
  for (let y = 0; y < height; y++) {
    const base = y * stride;
    const up = y > 0 ? -stride : 0, down = y < height - 1 ? stride : 0;
    for (let x = 0; x < width; x++) {
      const i = base + x * 4;
      data[i] = Math.min(across[i + up], across[i], across[i + down]);
      data[i + 1] = Math.min(across[i + 1 + up], across[i + 1], across[i + 1 + down]);
      data[i + 2] = Math.min(across[i + 2 + up], across[i + 2], across[i + 2 + down]);
    }
  }
}

/** Erode `data` by `radius` whole pixels, in place (a radius r square is r radius-1 squares). */
export function erode(data: Uint8ClampedArray, width: number, height: number, radius: number) {
  if (radius <= 0 || width <= 0 || height <= 0) return data;
  const across = new Uint8ClampedArray(data.length);
  for (let step = 0; step < radius; step++) erodeOnce(data, width, height, across);
  return data;
}

/** Survey's sizes are device pixels; `pixelsPerDevice` is how many picture pixels make one. Never less than one pixel. */
export function erodeRadius(devicePixels: number, pixelsPerDevice: number) {
  if (devicePixels <= 0) return 0;
  return Math.max(1, Math.round(devicePixels * (pixelsPerDevice > 0 && Number.isFinite(pixelsPerDevice) ? pixelsPerDevice : 1)));
}

/**
 * Thicken the lines of an RGBA picture at a level, in place: `mix` of the
 * `to` erode over the `from` erode, as Survey's filter shows it.
 */
export function thickenThinLines(data: Uint8ClampedArray, width: number, height: number, value: unknown, pixelsPerDevice = 1) {
  const level = normalizeThinLines(value) as ThinLinesLevel;
  const spec = THIN_LINE_LEVELS.find(entry => entry.id === level);
  if (!spec || level === "off") return data;
  const from = erodeRadius(spec.from ?? 0, pixelsPerDevice);
  const to = erodeRadius(spec.to ?? 0, pixelsPerDevice);
  const mix = spec.mix ?? 1;
  if (mix >= 1 || from === to) return erode(data, width, height, to);
  const a = erode(Uint8ClampedArray.from(data), width, height, from);
  const b = erode(Uint8ClampedArray.from(a), width, height, to - from);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (1 - mix) * a[i] + mix * b[i];
    data[i + 1] = (1 - mix) * a[i + 1] + mix * b[i + 1];
    data[i + 2] = (1 - mix) * a[i + 2] + mix * b[i + 2];
    data[i + 3] = a[i + 3];
  }
  return data;
}
