import { PAGE_SIZE_PRESETS, presetPageSizePt, type PageOrientation } from "@/lib/page-sizes";
import { PAPER_TEMPLATES, templateMarks, type PaperTemplateId, type PaperTone } from "@/vendor/survey-home/paperTemplates.js";

/**
 * A new blank document made in the browser, as Survey's (utils/blankPdf.js):
 * the same seven sizes, four papers and line spacing. A paper is drawn once
 * and stamped on every page, so a 100-page ARCH D grid stays small.
 */
const SIZE_IDS = ["letter", "legal", "tabloid", "arch-d", "a4", "a3", "a1"];
const METRIC = new Set(["a4", "a3", "a1"]);
const MM = 72 / 25.4;

export const BLANK_PAGE_SIZES = SIZE_IDS.flatMap((id) => PAGE_SIZE_PRESETS.filter((preset) => preset.id === id));

export const BLANK_PAPERS = [
  { id: "blank", label: "Blank" },
  { id: "lined", label: "Lined" },
  { id: "grid", label: "Grid" },
  { id: "dots", label: "Dots" },
] as const;
export type BlankPaper = (typeof BLANK_PAPERS)[number]["id"];

/** One tap makes this many pages of notebook paper, as in Survey. */
export { NOTEBOOK_PAGES } from "@/vendor/survey-home/paperTemplates.js";

/** Line colour (0 to 1) and weight (points) of a template's tones: Survey's
 * PAPER_TONES (utils/blankPagePaper.js). */
const TONES: Record<PaperTone, { rgb: [number, number, number]; thickness: number }> = {
  rule: { rgb: [0.72, 0.8, 0.9], thickness: 0.5 },
  major: { rgb: [0.48, 0.62, 0.8], thickness: 0.75 },
  margin: { rgb: [0.88, 0.45, 0.45], thickness: 0.75 },
  ink: { rgb: [0.35, 0.35, 0.38], thickness: 0.6 },
};

export const MAX_BLANK_PAGES = 100;

export function clampBlankPages(value: unknown): number {
  const count = Math.round(Number(value));
  return Number.isFinite(count) && count >= 1 ? Math.min(MAX_BLANK_PAGES, count) : 1;
}

export type PaperMark = { x1: number; y1: number; x2: number; y2: number; tone?: PaperTone };

/** The lines a paper puts on one page, in PDF points; a dot is a line with no length. */
export function paperMarks(paper: BlankPaper, width: number, height: number, metric = false): PaperMark[] {
  const base = metric ? 5 * MM : 18;
  const step = Math.min(width, height) > 1000 ? base * 2 : base;
  const marks: PaperMark[] = [];
  if (paper === "lined") {
    for (let y = height - step * 4; y > step * 2; y -= step * 1.5) {
      marks.push({ x1: step * 2, y1: y, x2: width - step * 2, y2: y });
    }
  } else if (paper === "grid") {
    for (let x = step; x < width; x += step) marks.push({ x1: x, y1: 0, x2: x, y2: height });
    for (let y = step; y < height; y += step) marks.push({ x1: 0, y1: y, x2: width, y2: y });
  } else if (paper === "dots") {
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) marks.push({ x1: x, y1: y, x2: x, y2: y });
    }
  }
  return marks;
}

/** "Blank document", or "Blank document 2", 3 … when the name is taken. */
export function uniqueDocumentName(base: string, existing: readonly string[]): string {
  const clean = base.trim() || "Blank document";
  const plain = (name: string) => name.trim().replace(/\.pdf$/i, "").toLowerCase();
  const taken = new Set(existing.map(plain));
  let name = clean;
  for (let n = 2; taken.has(plain(name)); n += 1) name = `${clean} ${n}`;
  return name;
}

function isTemplate(paper: BlankPaper | PaperTemplateId): paper is PaperTemplateId {
  return !BLANK_PAPERS.some(({ id }) => id === paper) && PAPER_TEMPLATES.some(({ id }) => id === paper);
}

export async function buildBlankPdf({ title, sizeId, orientation, pages, paper }: {
  title: string;
  sizeId: string;
  orientation: PageOrientation;
  pages: number;
  /** One of the four plain papers, or one of Survey's templates. */
  paper: BlankPaper | PaperTemplateId;
}): Promise<File> {
  const { PDFDocument, rgb, LineCapStyle } = await import("pdf-lib");
  const { widthPt, heightPt } = presetPageSizePt(sizeId, orientation) ?? { widthPt: 612, heightPt: 792 };
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  doc.setCreator("Walkthru");
  doc.setProducer("Walkthru");
  const metric = METRIC.has(sizeId);
  const marks: readonly PaperMark[] = isTemplate(paper)
    ? templateMarks(paper, { width: widthPt, height: heightPt }, metric)
    : paperMarks(paper, widthPt, heightPt, metric);
  let pattern: Awaited<ReturnType<typeof doc.embedPage>> | null = null;
  if (marks.length) {
    const sheet = (await PDFDocument.create()).addPage([widthPt, heightPt]);
    const dots = paper === "dots";
    for (const mark of marks) {
      const tone = TONES[mark.tone ?? "rule"];
      sheet.drawLine({
        start: { x: mark.x1, y: mark.y1 },
        end: { x: mark.x2, y: mark.y2 },
        thickness: dots ? 1.6 : tone.thickness,
        color: rgb(...tone.rgb),
        ...(dots ? { lineCap: LineCapStyle.Round } : {}),
      });
    }
    pattern = await doc.embedPage(sheet);
  }
  for (let i = 0; i < clampBlankPages(pages); i += 1) {
    const page = doc.addPage([widthPt, heightPt]);
    if (pattern) page.drawPage(pattern, { x: 0, y: 0, width: widthPt, height: heightPt });
  }
  const bytes = await doc.save();
  return new File([new Uint8Array(bytes)], `${title}.pdf`, { type: "application/pdf" });
}
