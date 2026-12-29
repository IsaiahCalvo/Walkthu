/**
 * What Export PDF was asked for: marks or none, and which pages. The words
 * and the page rules are Survey's (utils/exportPdfModes.js), so one dialog
 * reads the same in both apps.
 */
export type ExportMarks = "annotated" | "plain";
export type ExportPagesChoice = "all" | "current" | "marked" | "custom";

export type PdfExportChoice = {
  marks: ExportMarks;
  /** 1-based page numbers as Walkthru shows them; null is every page. */
  pages: number[] | null;
};

export const EXPORT_MARK_MODES: ReadonlyArray<{ id: ExportMarks; label: string; short: string }> = [
  { id: "annotated", label: "Annotated", short: "Marks stay editable in Acrobat, Bluebeam and Survey." },
  { id: "plain", label: "Plain", short: "Just the drawing, with no marks at all." },
];

/** "1-3, 6, 9-7" -> [1, 2, 3, 6, 7, 8, 9]. Doubles are dropped; the order is page order. */
export function parsePageList(text: string, numPages: number): { pages: number[] } | { error: string } {
  const raw = text.trim();
  if (!raw) return { error: "Type the pages to export, like 1-3, 6." };
  const picked = new Set<number>();
  for (const part of raw.split(/[,;\s]+/).filter(Boolean)) {
    const match = /^(\d+)(?:[-–](\d+))?$/.exec(part);
    if (!match) return { error: `"${part}" is not a page or a range like 2-5.` };
    let from = Number(match[1]);
    let to = match[2] ? Number(match[2]) : from;
    if (from > to) [from, to] = [to, from];
    if (from < 1 || to > numPages) return { error: `This PDF has pages 1 to ${numPages}.` };
    for (let page = from; page <= to; page += 1) picked.add(page);
  }
  return { pages: [...picked].sort((a, b) => a - b) };
}

/**
 * The file's name, without ".pdf". A copy with marks is "X-annotated", so it
 * can't land on top of the person's own file; one with no marks is "X", also
 * when marks were asked for and there are none (`unmarked`, as Survey). A
 * pick of pages adds them, as Survey does: "X-annotated-p3", "X-p2-7".
 */
export function exportBaseName(name: string, choice?: PdfExportChoice, unmarked = false): string {
  const base = name.trim().replace(/\.pdf$/i, "") || "document";
  const marks = unmarked || choice?.marks === "plain" ? "" : "-annotated";
  const pages = choice?.pages;
  const range = pages?.length
    ? pages.length === 1 ? `-p${pages[0]}` : `-p${pages[0]}-${pages[pages.length - 1]}`
    : "";
  return `${base}${marks}${range}`;
}
