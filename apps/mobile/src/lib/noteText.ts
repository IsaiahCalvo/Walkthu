// Use the same limit on insert and edit so local notes stay editable.
export const MAX_NOTE_LENGTH = 1_000_000;

export function notePreview(text: string) {
  if (text.length <= 300) return text;
  return text.slice(0, 300).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

// The web keeps a Node note as a TipTap document (JSON text); the phone and
// older rows keep plain text (apps/web/src/lib/note-content.ts reads both).
type DocNode = { type?: unknown; text?: unknown; marks?: unknown; content?: unknown };

function noteDoc(text: string): DocNode | null {
  const raw = text.trim();
  if (!raw.startsWith("{")) return null;
  try {
    const doc = JSON.parse(raw) as DocNode;
    return doc && typeof doc === "object" && doc.type === "doc" ? doc : null;
  } catch {
    return null;
  }
}

const BLOCKS = new Set(["paragraph", "heading", "blockquote", "listItem", "codeBlock", "tableRow"]);

function words(node: DocNode): string {
  if (node.type === "text") return typeof node.text === "string" ? node.text : "";
  if (node.type === "hardBreak") return "\n";
  const content = Array.isArray(node.content) ? (node.content as DocNode[]) : [];
  if (BLOCKS.has(String(node.type))) {
    const inner = content.map(words).join(BLOCKS.has(String(content[0]?.type)) ? "\n" : "");
    return node.type === "listItem" ? "• " + inner : inner;
  }
  return content.map(words).join("\n");
}

/** A note's words as the phone shows them: a web note's text, never its JSON (KAL-959). */
export function noteShownText(text: string) {
  const doc = noteDoc(text);
  return doc ? words(doc) : text;
}

const PLAIN = new Set(["doc", "paragraph", "text", "hardBreak"]);

/**
 * A web note with formatting, lists, tables, pictures or drawing. The phone
 * shows its words but doesn't edit it, since saving plain text would drop the rest.
 */
export function noteHasFormatting(text: string) {
  const doc = noteDoc(text);
  if (!doc) return false;
  const plain = (node: DocNode): boolean => PLAIN.has(String(node.type)) &&
    !(Array.isArray(node.marks) && node.marks.length) &&
    (!Array.isArray(node.content) || (node.content as DocNode[]).every(plain));
  return !plain(doc);
}
