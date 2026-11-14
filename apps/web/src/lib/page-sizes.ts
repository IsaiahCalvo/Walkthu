/**
 * Paper sizes for a new blank page, after Survey's Insert blank page picker:
 * US letter sizes, the ARCH and ANSI drawing sizes construction sheets use,
 * and ISO A sizes. Sizes are portrait, in PDF points (72 per inch).
 */
export type PageSizePreset = {
  id: string;
  label: string;
  /** Short size note shown beside the name, e.g. "24 × 36 in". */
  note: string;
  widthPt: number;
  heightPt: number;
};

const inches = (id: string, label: string, w: number, h: number): PageSizePreset => ({
  id,
  label,
  note: `${w} × ${h} in`,
  widthPt: w * 72,
  heightPt: h * 72,
});
const mm = (id: string, label: string, w: number, h: number): PageSizePreset => ({
  id,
  label,
  note: `${w} × ${h} mm`,
  widthPt: Math.round((w / 25.4) * 72 * 100) / 100,
  heightPt: Math.round((h / 25.4) * 72 * 100) / 100,
});

export const PAGE_SIZE_PRESETS: readonly PageSizePreset[] = [
  inches("letter", "Letter", 8.5, 11),
  inches("legal", "Legal", 8.5, 14),
  inches("tabloid", "Tabloid", 11, 17),
  inches("arch-a", "ARCH A", 9, 12),
  inches("arch-b", "ARCH B", 12, 18),
  inches("arch-c", "ARCH C", 18, 24),
  inches("arch-d", "ARCH D", 24, 36),
  inches("arch-e", "ARCH E", 36, 48),
  inches("ansi-c", "ANSI C", 17, 22),
  inches("ansi-d", "ANSI D", 22, 34),
  inches("ansi-e", "ANSI E", 34, 44),
  mm("a4", "A4", 210, 297),
  mm("a3", "A3", 297, 420),
  mm("a2", "A2", 420, 594),
  mm("a1", "A1", 594, 841),
  mm("a0", "A0", 841, 1189),
];

export type PageOrientation = "portrait" | "landscape";

/** A preset's size turned to the orientation; null for an unknown id. */
export function presetPageSizePt(
  id: string,
  orientation: PageOrientation,
): { widthPt: number; heightPt: number } | null {
  const preset = PAGE_SIZE_PRESETS.find((candidate) => candidate.id === id);
  if (!preset) return null;
  return orientation === "landscape"
    ? { widthPt: preset.heightPt, heightPt: preset.widthPt }
    : { widthPt: preset.widthPt, heightPt: preset.heightPt };
}
