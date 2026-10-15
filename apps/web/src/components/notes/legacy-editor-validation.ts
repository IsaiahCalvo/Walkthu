const nodes = new Set([
  "doc", "paragraph", "heading", "text", "hardBreak", "bulletList", "orderedList",
  "listItem", "taskList", "taskItem", "blockquote", "codeBlock", "horizontalRule",
  "table", "tableRow", "tableCell", "tableHeader", "image", "drawingCanvas", "youtube",
]);
const marks = new Set(["bold", "italic", "underline", "strike", "code", "highlight", "link"]);
const blocks = ["paragraph", "heading", "bulletList", "orderedList", "taskList", "blockquote", "codeBlock", "horizontalRule", "table", "image", "drawingCanvas", "youtube"];
const children: Record<string, string[]> = {
  doc: blocks, paragraph: ["text", "hardBreak"], heading: ["text", "hardBreak"],
  codeBlock: ["text"], blockquote: blocks, bulletList: ["listItem"], orderedList: ["listItem"],
  taskList: ["taskItem"], listItem: blocks, taskItem: blocks,
  table: ["tableRow"], tableRow: ["tableCell", "tableHeader"], tableCell: blocks, tableHeader: blocks,
};
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** Reject structures that the retained editor would silently discard. */
export function legacyEditorProblem(content: string): string | null {
  let root: unknown;
  try { root = JSON.parse(content); } catch { return "This note could not be read."; }
  const pending = [{ node: root, depth: 0 }];
  let count = 0;
  while (pending.length) {
    const { node, depth } = pending.pop()!;
    if (++count > 50_000 || depth > 64) return "This note exceeds the editor's structural limits.";
    if (!object(node) || typeof node.type !== "string" || !nodes.has(node.type)) return "This note uses an unsupported content type.";
    if (node.type === "text" && typeof node.text !== "string") return "This note contains malformed text.";
    if (node.attrs !== undefined && !object(node.attrs)) return "This note contains malformed formatting.";
    if (node.marks !== undefined && (!Array.isArray(node.marks) || node.marks.some((mark) => !object(mark) || typeof mark.type !== "string" || !marks.has(mark.type)))) return "This note uses unsupported text formatting.";
    if (node.content !== undefined) {
      if (!Array.isArray(node.content) || pending.length + node.content.length > 50_000) return "This note contains malformed content.";
      if (node.content.some((child) => !object(child) || !children[node.type as string]?.includes(String(child.type)))) return "This note contains unsupported nested content.";
      if (["listItem", "taskItem"].includes(node.type) && (!object(node.content[0]) || node.content[0].type !== "paragraph")) return "This note contains malformed list content.";
      for (const child of node.content) pending.push({ node: child, depth: depth + 1 });
    }
  }
  return null;
}
