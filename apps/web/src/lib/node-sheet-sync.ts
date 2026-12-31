/**
 * A live Excel workbook of a walkthrough's node list (KAL-644 slice 4, flag
 * `onedrive`). "Sync with Excel" reads the workbook, brings in what was
 * changed there, and writes the workbook again from Walkthru.
 *
 * Plain rules, no guessing (docs/suite/SUITE-RULES.md):
 * - A row belongs to a node only by the hidden Walkthru id in column A.
 * - Node, Category, Location and Notes can be changed in Excel. Everything else comes
 *   from Walkthru every time.
 * - A cell that differs from the last sync was changed in Excel; a node value
 *   that differs from it was changed in Walkthru. Changed on one side only:
 *   that side wins. Changed on both: Walkthru's value stays, and the sync
 *   says which cells.
 * - A row with no Walkthru id (someone typed it in Excel) stays as it is, at
 *   the bottom. It never makes a node.
 * - A node deleted in Walkthru leaves the workbook.
 */

import { nodeListPageNumbers, noteToPlainText } from "@/lib/node-list-export";
import { pageOrderKey } from "@/lib/page-order";
import { planDisplayName } from "@/lib/plan-display-name";
import type { NoteRecord, WalkthroughDetails } from "@/lib/walkthrough-read-model/types";

export const SHEET_NAME = "Nodes";

export const SHEET_COLUMNS = [
  "Walkthru id",
  "Node",
  "Category",
  "Plan",
  "Page",
  "Building",
  "Wing",
  "Floor",
  "Location",
  "Notes",
] as const;

export type SheetColumn = (typeof SHEET_COLUMNS)[number];

/** What Excel can change, by the node's own field name. */
export const EDITABLE_FIELDS = ["title", "location", "notes", "category"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

const COLUMN_OF: Record<EditableField, SheetColumn> = {
  title: "Node",
  category: "Category",
  location: "Location",
  notes: "Notes",
};

export const FIELD_LABEL: Record<EditableField, string> = {
  title: "Node",
  category: "Category",
  location: "Location",
  notes: "Notes",
};

export type EditableValues = Record<Exclude<EditableField, "category">, string> & { category?: string };

/** One node as the workbook shows it. */
export type AppSheetRow = EditableValues & {
  id: string;
  category: string;
  plan: string;
  page: string;
  building: string;
  wing: string;
  floor: string;
  /** Fields Excel can't change on this node (a drawn or formatted note). */
  locked?: EditableField[];
};

/** One data row read from the workbook, by header name. */
export type ReadSheetRow = {
  id: string | null;
  cells: Partial<Record<SheetColumn, string>>;
  /** Its row number in the workbook, so its other cells and its looks go along with it. */
  at: number;
};

export type Baseline = Record<string, EditableValues>;

export type SheetWrite = { nodeId: string; field: EditableField; value: string };
export type SheetClash = { nodeId: string; field: EditableField; walkthru: string; excel: string };

export type SyncPlan = {
  /** Values to save to nodes. */
  writes: SheetWrite[];
  /** Cells changed on both sides; Walkthru's value stays. */
  clashes: SheetClash[];
  /** The workbook's data rows after the sync, in SHEET_COLUMNS order. */
  rows: string[][];
  /** Rows with no Walkthru id, kept below the nodes. */
  keptRows: string[][];
  /** The workbook row each of `rows`, then each of `keptRows`, came from. */
  from: (number | null)[];
  /** Notes changed in Excel that only Walkthru can change (SheetWrite.value is Excel's). */
  locked: SheetWrite[];
  /** What each node's editable cells hold after the sync, if every write saves. */
  nextBaseline: Baseline;
};

/** Cell text the way both sides compare it: no stray spaces, one kind of line break. */
export function cleanCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\r\n?/g, "\n").trim();
}

export function editableOf(row: AppSheetRow): EditableValues {
  return { title: row.title, location: row.location, notes: row.notes, category: row.category };
}

export function rowCells(row: AppSheetRow): string[] {
  return [
    row.id,
    row.title,
    row.category,
    row.plan,
    row.page,
    row.building,
    row.wing,
    row.floor,
    row.location,
    row.notes,
  ];
}

/**
 * Reads the workbook's rows (header row first) into rows by header name. A
 * column someone moved is still found by its header; a header Walkthru does
 * not know is ignored, and so is a cell read as null (its formula failed), so
 * Walkthru's value stays. Null when the Walkthru id column is gone.
 */
export function readSheetRows(table: unknown[][]): ReadSheetRow[] | null {
  const header = (table[0] ?? []).map(cleanCell);
  const indexOf = new Map<SheetColumn, number>();
  for (const column of SHEET_COLUMNS) {
    const at = header.indexOf(column);
    if (at >= 0) indexOf.set(column, at);
  }
  const idAt = indexOf.get("Walkthru id");
  if (idAt === undefined) return null;
  const rows: ReadSheetRow[] = [];
  for (const [index, line] of table.slice(1).entries()) {
    const raw = (line ?? []).map(cleanCell);
    if (!raw.some(Boolean)) continue;
    const cells: Partial<Record<SheetColumn, string>> = {};
    for (const [column, at] of indexOf) if (line[at] !== null) cells[column] = raw[at] ?? "";
    rows.push({ id: raw[idAt] || null, cells, at: index + 2 });
  }
  return rows;
}

/** A kept row put back in SHEET_COLUMNS order, so it lines up after a rewrite. */
function keptRow(row: ReadSheetRow): string[] {
  return SHEET_COLUMNS.map((column) => row.cells[column] ?? "");
}

export function planSheetSync({
  app,
  sheet,
  baseline,
  editable = EDITABLE_FIELDS,
}: {
  app: AppSheetRow[];
  /** Null for a new workbook. */
  sheet: ReadSheetRow[] | null;
  baseline: Baseline;
  /** Location is only editable where Walkthru loads it (the `suite` flag). */
  editable?: readonly EditableField[];
}): SyncPlan {
  const appIds = new Set(app.map((row) => row.id));
  const sheetById = new Map<string, ReadSheetRow>();
  const keptRows: string[][] = [];
  const keptFrom: number[] = [];
  const keep = (row: ReadSheetRow) => {
    keptRows.push(keptRow(row));
    keptFrom.push(row.at);
  };
  for (const row of sheet ?? []) {
    // The first row with an id is that node's; a copy of it is kept as typed.
    if (row.id && appIds.has(row.id) && !sheetById.has(row.id)) sheetById.set(row.id, row);
    else if (!row.id) keep(row);
    else if (!appIds.has(row.id) && !(row.id in baseline)) keep(row);
    else if (appIds.has(row.id)) keep({ ...row, cells: { ...row.cells, "Walkthru id": "" } });
    // Else: a node Walkthru deleted since the last sync. Its row goes.
  }

  const writes: SheetWrite[] = [];
  const clashes: SheetClash[] = [];
  const locked: SheetWrite[] = [];
  const nextBaseline: Baseline = {};
  const rows = app.map((appRow) => {
    const out: AppSheetRow = { ...appRow };
    const was = baseline[appRow.id];
    const inSheet = sheetById.get(appRow.id);
    for (const field of EDITABLE_FIELDS) {
      if (!inSheet || !was || was[field] === undefined || inSheet.cells[COLUMN_OF[field]] === undefined || !editable.includes(field)) continue;
      const excel = cleanCell(inSheet.cells[COLUMN_OF[field]]);
      const walkthru = cleanCell(appRow[field]);
      const before = cleanCell(was[field]);
      if (excel === walkthru || excel === before) continue;
      if (appRow.locked?.includes(field)) {
        locked.push({ nodeId: appRow.id, field, value: excel });
      } else if (walkthru === before) {
        writes.push({ nodeId: appRow.id, field, value: excel });
        out[field] = excel;
      } else {
        clashes.push({ nodeId: appRow.id, field, walkthru, excel });
      }
    }
    nextBaseline[appRow.id] = editableOf(out);
    return rowCells(out);
  });
  const from = [...app.map((row) => sheetById.get(row.id)?.at ?? null), ...keptFrom];
  return { writes, clashes, locked, rows, keptRows, from, nextBaseline };
}

/**
 * True when the workbook already holds exactly what a sync would write: the
 * header in Walkthru's order and the same rows. Then a sync writes nothing,
 * so OneDrive keeps no new version and the next check sees no change. Columns
 * someone added after Walkthru's are theirs and don't count.
 */
export function sheetMatches(table: unknown[][] | null, rows: string[][]): boolean {
  if (!table) return false;
  const width = SHEET_COLUMNS.length;
  const header = (table[0] ?? []).map(cleanCell);
  if (header.slice(0, width).join("\u0000") !== SHEET_COLUMNS.join("\u0000")) return false;
  const lines = table
    .slice(1)
    .map((line) => (line ?? []).map(cleanCell))
    .filter((line) => line.some(Boolean));
  if (lines.length !== rows.length) return false;
  return lines.every((line, index) => {
    const want = rows[index]!;
    return SHEET_COLUMNS.every((_, at) => (line[at] ?? "") === cleanCell(want[at]));
  });
}

/** Plain text from Excel as a notes document: one paragraph per line. */
export function plainTextToNoteDoc(text: string): string {
  const content = text.split("\n").map((line) =>
    line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" },
  );
  return JSON.stringify({ type: "doc", content });
}

/** An Excel cell holds at most 32,767 characters. */
const MAX_CELL_CHARS = 32_000;
const PLAIN_NODE_TYPES = new Set(["doc", "paragraph", "text", "hardBreak"]);

/**
 * A note Excel can change: typed, and only words in paragraphs. One with
 * drawing, formatting, lists, tables or pictures is shown but kept as it is,
 * so a sync never flattens it.
 */
export function noteIsPlain(note: Pick<NoteRecord, "text" | "input_kind"> | undefined): boolean {
  if (!note?.text?.trim()) return true;
  if (note.input_kind === "freehand") return false;
  const raw = note.text.trim();
  if (!raw.startsWith("{")) return true;
  try {
    const walk = (node: unknown): boolean => {
      if (!node || typeof node !== "object") return false;
      const record = node as { type?: unknown; marks?: unknown; content?: unknown };
      if (!PLAIN_NODE_TYPES.has(String(record.type))) return false;
      if (Array.isArray(record.marks) && record.marks.length) return false;
      return !Array.isArray(record.content) || record.content.every(walk);
    };
    return walk(JSON.parse(raw));
  } catch {
    return false;
  }
}

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** Each node as one workbook row, in plan, page and name order. */
export function appSheetRows(
  details: Pick<WalkthroughDetails, "floors" | "nodes" | "nodeTypes" | "nodeNotes"> & { name?: string; pageOrder?: WalkthroughDetails["pageOrder"] },
): AppSheetRow[] {
  const floorOrder = new Map(
    [...details.floors]
      .sort((a, b) => a.level_index - b.level_index)
      .map((floor, index) => [floor.id, { index, name: planDisplayName(details.name, details.floors, floor) }]),
  );
  const typeNames = new Map(details.nodeTypes.map((type) => [type.id, type.name]));
  // The page as the walk numbers it, as in the exported list: added pages
  // count where they sit, and a Node on a deleted page is left out.
  const pageNumbers = nodeListPageNumbers(details.floors, details.pageOrder);
  return details.nodes
    .map((node, order) => {
      const listed = pageNumbers.get(pageOrderKey({ floorId: node.floor_id.toLowerCase(), pageIndex: node.pageIndex }));
      return { node, order, page: listed === undefined ? node.pageIndex + 1 : listed };
    })
    .filter((entry): entry is typeof entry & { page: number } => entry.page !== null)
    .sort((a, b) => {
      const floorA = floorOrder.get(a.node.floor_id)?.index ?? Number.MAX_SAFE_INTEGER;
      const floorB = floorOrder.get(b.node.floor_id)?.index ?? Number.MAX_SAFE_INTEGER;
      return (
        floorA - floorB ||
        a.page - b.page ||
        byName.compare(a.node.title, b.node.title) ||
        a.order - b.order
      );
    })
    .map(({ node, page }) => {
      const note = details.nodeNotes[node.id];
      const text = noteToPlainText(note);
      const locked: EditableField[] = [];
      if (!noteIsPlain(note) || text.length > MAX_CELL_CHARS) locked.push("notes");
      return {
        id: node.id,
        title: cleanCell(node.title),
        category: (node.nodeTypeId && typeNames.get(node.nodeTypeId)) || "",
        plan: floorOrder.get(node.floor_id)?.name ?? "",
        page: String(page),
        building: node.building ?? "",
        wing: node.wing ?? "",
        floor: node.floorLabel ?? "",
        location: cleanCell(node.location),
        notes: cleanCell(text.slice(0, MAX_CELL_CHARS)),
        ...(locked.length ? { locked } : {}),
      };
    });
}

/**
 * The plan after some writes did not save: those cells go back to Walkthru's
 * value in the workbook and in the baseline, so the next sync doesn't take
 * the refused value as an Excel change again and again.
 */
export function withoutFailedWrites(app: AppSheetRow[], plan: SyncPlan, failed: SheetWrite[]): SyncPlan {
  if (!failed.length) return plan;
  const byId = new Map(app.map((row) => [row.id, row]));
  const nextBaseline: Baseline = { ...plan.nextBaseline };
  for (const write of failed) {
    const appRow = byId.get(write.nodeId);
    if (!appRow) continue;
    nextBaseline[write.nodeId] = { ...nextBaseline[write.nodeId], [write.field]: appRow[write.field] };
  }
  const rows = plan.rows.map((cells) => {
    const id = cells[0];
    const values = nextBaseline[id];
    const appRow = byId.get(id);
    if (!values || !appRow) return cells;
    return rowCells({ ...appRow, ...values, category: values.category ?? appRow.category });
  });
  return { ...plan, rows, nextBaseline, writes: plan.writes.filter((w) => !failed.includes(w)) };
}
