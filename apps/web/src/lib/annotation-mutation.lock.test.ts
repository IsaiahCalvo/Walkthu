import { describe, expect, it } from "vitest";
import { lockedChangeAllowed, normalizeAnnotationStroke } from "./annotation-mutation";

const points = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.2, yPct: 0.2 },
];
const line = {
  points,
  geometry: { type: "centerline" as const, segments: [points] },
  color: "#000000",
  opacity: 1,
  widthPx: 2,
};

describe("locked marks", () => {
  it("keeps a lock and drops an unlock", () => {
    const locked = normalizeAnnotationStroke({ ...line, locked: true });
    expect(locked.ok && locked.value.locked).toBe(true);
    const open = normalizeAnnotationStroke({ ...line, locked: false });
    expect(open.ok && "locked" in open.value).toBe(false);
    expect(normalizeAnnotationStroke({ ...line, locked: "yes" }).ok).toBe(false);
  });

  it("accepts only the scale field when editing a sheet's locked scale record", () => {
    const scale = { ptPerUnit: 18, unit: "ft", label: "quarter" };
    const stored = { ...line, locked: true, opacity: 0, pageScale: scale };
    expect(normalizeAnnotationStroke(stored).ok).toBe(true);
    expect(normalizeAnnotationStroke({ ...stored, opacity: 1 }).ok).toBe(false);
    expect(normalizeAnnotationStroke({ ...stored, locked: false }).ok).toBe(false);
    const updated = { ...stored, pageScale: { ...scale, ptPerUnit: 9 } };
    expect(lockedChangeAllowed(stored, updated)).toBe(true);
    expect(lockedChangeAllowed(stored, { ...updated, color: "#ffffff" })).toBe(false);
  });

  it("lets a locked mark only be unlocked or reordered", () => {
    const locked = { ...line, locked: true };
    expect(lockedChangeAllowed(line, null)).toBe(true);
    expect(lockedChangeAllowed(line, { ...line, color: "#ff0000" })).toBe(true);
    expect(lockedChangeAllowed(locked, null)).toBe(false);
    expect(lockedChangeAllowed(locked, { ...locked, color: "#ff0000" })).toBe(false);
    expect(lockedChangeAllowed(locked, { ...locked, points: [points[1]!, points[0]!] })).toBe(false);
    expect(lockedChangeAllowed(locked, line)).toBe(true);
    expect(lockedChangeAllowed(locked, { ...locked, stackOrder: 2 })).toBe(true);
  });
});
