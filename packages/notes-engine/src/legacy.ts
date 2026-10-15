import { parseNotesDocument } from "@walkthrough/shared";
import { Text, type Store } from "@blocksuite/store";
import { generateFractionalIndexingKeyBetween } from "@blocksuite/affine/shared/utils";
import { legacyText } from "./legacy-text";

type Node = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: Node[] };
export class UnsupportedLegacyError extends Error {
  readonly code = "UNSUPPORTED_LEGACY_NOTES";
  constructor() { super("This note contains content the native Notes editor cannot import without loss. Keep using the original editor."); this.name = "UnsupportedLegacyError"; }
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const safeLink = (v: unknown) => typeof v === "string" && /^(https?:\/\/|mailto:|tel:)/i.test(v);
function check(value: unknown, depth = 0): value is Node {
  if (depth > 32 || !record(value) || typeof value.type !== "string") return false;
  if (Object.keys(value).some(k => !["type", "text", "attrs", "marks", "content"].includes(k))) return false;
  if (!new Set(["doc", "paragraph", "heading", "text", "hardBreak", "bulletList", "orderedList", "taskList", "listItem", "taskItem", "table", "tableRow", "tableCell"]).has(value.type)) return false;
  if (value.text !== undefined && (value.type !== "text" || typeof value.text !== "string")) return false;
  if (value.attrs !== undefined) {
    if (!record(value.attrs)) return false;
    for (const [key, attr] of Object.entries(value.attrs)) {
      if (attr == null) continue;
      if (value.type === "heading" && key === "level" && Number.isInteger(attr) && Number(attr) >= 1 && Number(attr) <= 6) continue;
      if (value.type === "taskItem" && key === "checked" && typeof attr === "boolean") continue;
      if (value.type === "orderedList" && key === "start" && attr === 1) continue;
      if (["tableCell", "tableHeader"].includes(value.type) && ["colspan", "rowspan"].includes(key) && attr === 1) continue;
      if (value.type === "tableCell" && key === "colwidth" && Array.isArray(attr) && attr.length === 1 && attr.every(n => Number.isFinite(n) && Number(n) >= 24 && Number(n) <= 10_000)) continue;
      if (key === "textAlign" && attr === "left") continue;
      return false;
    }
  }
  if (value.marks !== undefined) {
    if (value.type !== "text" || !Array.isArray(value.marks)) return false;
    for (const mark of value.marks) {
      if (!record(mark) || typeof mark.type !== "string") return false;
      if (["bold", "italic", "underline", "strike", "code"].includes(mark.type) && (!mark.attrs || Object.keys(mark.attrs).length === 0)) continue;
      if (mark.type === "link" && record(mark.attrs) && safeLink(mark.attrs.href)) {
        const safeAttrs = Object.entries(mark.attrs).every(([k,v]) => k === "href" || v == null || k === "target" && v === "_blank" || k === "rel" && ["noopener noreferrer nofollow", "noopener noreferrer", "nofollow"].includes(String(v)));
        if (safeAttrs) continue;
      }
      return false;
    }
  }
  if (value.content !== undefined && (!Array.isArray(value.content) || !value.content.every(n => check(n, depth + 1)))) return false;
  const children = (value.content ?? []) as Node[];
  if (["paragraph", "heading"].includes(value.type)) return children.every(n => ["text", "hardBreak"].includes(n.type)) && children.reduce((length,n)=>length+(n.type === "hardBreak" ? 1 : n.text?.length ?? 0),0)<=200_000;
  if (["tableCell", "tableHeader"].includes(value.type)) return children.length === 1 && children[0].type === "paragraph";
  if (value.type === "table") {
    if (!children.length || children.length>1000 || (children[0].content?.length ?? 0)>1000 || children.length*(children[0].content?.length ?? 0)>100_000 || !children.every(n => n.type === "tableRow" && (n.content?.length ?? 0) === (children[0].content?.length ?? 0))) return false;
    return children.every(row => row.content!.every((cell,c) => JSON.stringify(cell.attrs?.colwidth ?? null) === JSON.stringify(children[0].content![c].attrs?.colwidth ?? null)));
  }
  if (value.type === "tableRow") return children.length > 0 && children.every(n => ["tableCell", "tableHeader"].includes(n.type));
  if (["bulletList", "orderedList", "taskList"].includes(value.type)) return children.every(n => n.type === (value.type === "taskList" ? "taskItem" : "listItem"));
  if (["listItem", "taskItem"].includes(value.type)) return children.length > 0 && children[0].type === "paragraph" && children.slice(1).every(n => ["bulletList", "orderedList", "taskList"].includes(n.type));
  if (value.type === "doc") return children.every(n => ["paragraph", "heading", "bulletList", "orderedList", "taskList", "table"].includes(n.type));
  return ["text", "hardBreak"].includes(value.type) && !children.length;
}
export function canImportLegacy(content: string): boolean {
  const parsed = parseNotesDocument(content);
  if (parsed.kind === "empty") return true;
  if (parsed.kind !== "legacy") return false;
  if (parsed.format === "plain-text") return parsed.content.split(/\r?\n/).every(line=>line.length<=200_000);
  try { const node: unknown = JSON.parse(parsed.content); return check(node) && node.type === "doc"; } catch { return false; }
}
export function importLegacy(store: Store, noteId: string, content: string) {
  if (!canImportLegacy(content)) throw new UnsupportedLegacyError();
  const parsed = parseNotesDocument(content);
  if (parsed.kind !== "legacy") return;
  if (parsed.format === "plain-text") { for (const line of content.split(/\r?\n/)) store.addBlock("affine:paragraph", { text: new Text(line) }, noteId); return; }
  const root = JSON.parse(parsed.content) as Node;
  const append = (node: Node, parent: string, listType?: string) => {
    if (["bulletList", "orderedList", "taskList"].includes(node.type)) {
      const kind = node.type === "bulletList" ? "bulleted" : node.type === "orderedList" ? "numbered" : "todo";
      for (const child of node.content ?? []) append(child, parent, kind);
    } else if (["listItem", "taskItem"].includes(node.type)) {
      const id = store.addBlock("affine:list", { type: listType, checked: node.attrs?.checked === true, text: legacyText(node.content![0]) }, parent);
      for (const child of node.content!.slice(1)) append(child, id);
    } else if (node.type === "table") {
      const rows = node.content!;
      const count = rows[0].content!.length;
      const cells: Record<string, { text: Text }> = {}, columns: Record<string, unknown> = {}, rowMap: Record<string, unknown> = {};
      let columnOrder: string | null = null, rowOrder: string | null = null;
      for (let c = 0; c < count; c++) { columnOrder=generateFractionalIndexingKeyBetween(columnOrder,null);columns[`c${c}`] = { columnId: `c${c}`, order: columnOrder, width: (rows[0].content![c].attrs?.colwidth as number[] | undefined)?.[0] ?? 180 }; }
      rows.forEach((row,r) => { rowOrder=generateFractionalIndexingKeyBetween(rowOrder,null);rowMap[`r${r}`] = { rowId: `r${r}`, order: rowOrder }; row.content!.forEach((cell,c) => { cells[`r${r}:c${c}`] = { text:legacyText(cell.content![0]) }; }); });
      store.addBlock("affine:table", { rows: rowMap, columns, cells }, parent);
    } else store.addBlock("affine:paragraph", { type: node.type === "heading" ? `h${node.attrs?.level ?? 1}` : "text", text: legacyText(node) }, parent);
  };
  for (const node of root.content ?? []) append(node, noteId);
}
