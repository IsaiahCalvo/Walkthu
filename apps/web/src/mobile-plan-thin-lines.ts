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

/**
 * Survey's sizes are device pixels; `pixelsPerDevice` is how many picture
 * pixels make one. Survey's erode runs on the page as the screen shows it, so
 * on a picture drawn coarser than the screen (`pixelsPerDevice` under 1, a
 * capped crop) one device pixel is less than one picture pixel: the radius
 * stays fractional here, never rounded up to a whole picture pixel, or lines
 * would come out thicker than Survey's. A radius within 0.05 of a whole number
 * is that number (no blend for float noise).
 */
export function erodeRadius(devicePixels: number, pixelsPerDevice: number) {
  if (!(devicePixels > 0)) return 0;
  const radius = devicePixels * (pixelsPerDevice > 0 && Number.isFinite(pixelsPerDevice) ? pixelsPerDevice : 1);
  const whole = Math.round(radius);
  return Math.abs(radius - whole) < 0.05 ? whole : radius;
}

/**
 * How much of each whole-pixel erode makes up an erode of `radius`, a
 * fractional radius as the blend of the two whole radii either side (its
 * darkness spread over the extra pixel, as the screen's resampling does).
 */
function erodeWeights(radius: number, weight: number, into: Map<number, number>) {
  if (!(weight > 0)) return into;
  const below = Math.floor(radius), share = radius - below;
  into.set(below, (into.get(below) ?? 0) + weight * (1 - share));
  if (share > 0) into.set(below + 1, (into.get(below + 1) ?? 0) + weight * share);
  return into;
}

/**
 * Thicken the lines of an RGBA picture at a level, in place: `mix` of the
 * `to` erode over the `from` erode, as Survey's filter shows it, each erode
 * sized in device pixels (see erodeRadius).
 */
export function thickenThinLines(data: Uint8ClampedArray, width: number, height: number, value: unknown, pixelsPerDevice = 1) {
  const level = normalizeThinLines(value) as ThinLinesLevel;
  const spec = THIN_LINE_LEVELS.find(entry => entry.id === level);
  if (!spec || level === "off") return data;
  const mix = spec.mix ?? 1;
  const weights = new Map<number, number>();
  if (mix >= 1 || spec.from === spec.to) erodeWeights(erodeRadius(spec.to ?? 0, pixelsPerDevice), 1, weights);
  else {
    erodeWeights(erodeRadius(spec.from ?? 0, pixelsPerDevice), 1 - mix, weights);
    erodeWeights(erodeRadius(spec.to ?? 0, pixelsPerDevice), mix, weights);
  }
  const radii = [...weights.entries()].filter(([, weight]) => weight > 0).sort((a, b) => a[0] - b[0]);
  if (radii.length === 1) return erode(data, width, height, radii[0]![0]);
  // Each whole erode grows from the one before, so the blend costs no more
  // steps than the largest radius.
  const sum = new Float32Array(data.length);
  const work = Uint8ClampedArray.from(data);
  let at = 0;
  for (const [radius, weight] of radii) {
    erode(work, width, height, radius - at);
    at = radius;
    for (let i = 0; i < data.length; i += 4) {
      sum[i] += weight * work[i];
      sum[i + 1] += weight * work[i + 1];
      sum[i + 2] += weight * work[i + 2];
    }
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = sum[i];
    data[i + 1] = sum[i + 1];
    data[i + 2] = sum[i + 2];
  }
  return data;
}
