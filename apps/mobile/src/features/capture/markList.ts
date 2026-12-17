import type { PlanMark } from "./marks";
import { markTool } from "./selectionPaint";

// Survey's Annotations list (sidebar/MarkupsPanel, utils/markupList.js): every
// mark on the plan in one list, grouped by kind, with search and kind chips.
// Pure rules here; the panel draws them.

export type MarkKind = "pen" | "highlighter" | "rectangle" | "ellipse" | "cloud" | "polygon" | "polyline" |
  "line" | "arrow" | "text" | "callout" | "measure" | "markup";
export const MARK_KIND_LABELS: Record<MarkKind, string> = {
  pen: "Pen", highlighter: "Highlighter", rectangle: "Rectangle", ellipse: "Ellipse", cloud: "Cloud",
  polygon: "Polygon", polyline: "Polyline", line: "Line", arrow: "Arrow", text: "Text box", callout: "Callout",
  measure: "Measurement", markup: "Text markup",
};
const ORDER: MarkKind[] = ["pen", "highlighter", "line", "arrow", "polyline", "rectangle", "ellipse", "polygon", "cloud",
  "text", "callout", "measure", "markup"];

export type MarkRow = { id: string; mark: PlanMark; kind: MarkKind; kindLabel: string; text: string; color: string; pageNumber: number };

export function markKind(mark: Pick<PlanMark, "kind" | "stroke">): MarkKind {
  if (mark.stroke.textMarkup) return "markup";
  if (mark.stroke.measure) return "measure";
  return markTool(mark);
}

/** Every live mark on the floor's shown pages, in page order, numbered as the pages are shown. */
export function buildMarkRows(marks: readonly PlanMark[], floorId: string | null, pages: readonly { pageIndex: number }[]): MarkRow[] {
  const numbers = new Map(pages.map((page, index) => [page.pageIndex, index + 1]));
  const rows: MarkRow[] = [];
  for (const mark of marks) {
    const pageNumber = numbers.get(mark.page_index);
    if (mark.deleted_at || mark.floor_id !== floorId || pageNumber === undefined || !mark.stroke?.points?.length) continue;
    const kind = markKind(mark);
    rows.push({ id: mark.id, mark, kind, kindLabel: MARK_KIND_LABELS[kind], text: mark.stroke.text?.value?.trim() ?? "",
      color: mark.stroke.color, pageNumber });
  }
  return rows.sort((a, b) => a.pageNumber - b.pageNumber || (a.mark.stroke.stackOrder ?? 0) - (b.mark.stroke.stackOrder ?? 0));
}

/** Survey's search: words in the kind, the text, or "p3" for a page; and the chosen kinds. */
export function filterMarkRows(rows: readonly MarkRow[], query: string, kinds: ReadonlySet<MarkKind>): MarkRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(row => (kinds.size === 0 || kinds.has(row.kind)) && words.every(word => {
    const page = /^p\.?(\d+)$/.exec(word);
    if (page) return row.pageNumber === Number(page[1]);
    return row.kindLabel.toLowerCase().includes(word) || row.text.toLowerCase().includes(word);
  }));
}

export function groupMarkRows(rows: readonly MarkRow[]) {
  const groups = new Map<MarkKind, MarkRow[]>();
  for (const row of rows) groups.set(row.kind, [...(groups.get(row.kind) ?? []), row]);
  return ORDER.filter(kind => groups.has(kind)).map(kind => ({ kind, label: MARK_KIND_LABELS[kind], rows: groups.get(kind)! }));
}

/** The summary line under the search: "12 annotations", or "3 of 12 annotations" while filtered. */
export function markSummary(total: number, shown: number, filtered: boolean) {
  if (total === 0) return "No annotations yet. Marks you draw show up here.";
  const noun = (count: number) => count === 1 ? "annotation" : "annotations";
  return filtered ? `${shown} of ${total} ${noun(total)}` : `${total} ${noun(total)}`;
}
