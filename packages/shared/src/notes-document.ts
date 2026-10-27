export const NOTES_DOCUMENT_TYPE = "walkthru-notes";
export const NOTES_DOCUMENT_VERSION = 1;
export const NOTES_ENGINE_VERSION = "0.22.4";
/** Wire discriminator emitted by the published BlockSuite Boxed serializer. */
export const NOTES_NATIVE_BOX_TYPE = "$blocksuite:internal:native$";
export const MAX_NOTES_DOCUMENT_CHARS = 1_000_000;
export const MAX_NOTES_UPDATE_CHARS = 800_000;
export const MAX_NOTES_SUMMARY_CHARS = 20_000;
export const MAX_NOTES_MODEL_COUNT = 100_000;

export type NotesDocumentV1 = {
  type: typeof NOTES_DOCUMENT_TYPE;
  version: typeof NOTES_DOCUMENT_VERSION;
  engine: "blocksuite";
  engineVersion: typeof NOTES_ENGINE_VERSION;
  /** A complete Yjs update, not a delta that depends on a previous revision. */
  update: string;
  /** Display/search metadata; never evidence that a document is safe to delete. */
  summary: { text: string; blockCount: number; shapeCount: number };
  /** Original content retained byte-for-byte when an explicit import is supported. */
  legacyContent?: string;
};

export type ParsedNotesDocument =
  | { kind: "empty" }
  | { kind: "legacy"; format: "plain-text" | "tiptap"; content: string }
  | { kind: "canvas"; document: NotesDocumentV1 }
  | { kind: "unsupported"; reason: string }
  | { kind: "invalid"; reason: string };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function exactKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function isCanonicalNotesUpdate(update: unknown): update is string {
  if (typeof update !== "string" || update.length < 4 ||
      update.length > MAX_NOTES_UPDATE_CHARS || update.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(update)) return false;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  if (update.endsWith("==")) return (alphabet.indexOf(update.at(-3)!) & 15) === 0;
  if (update.endsWith("=")) return (alphabet.indexOf(update.at(-2)!) & 3) === 0;
  return true;
}

function canvasDocument(value: Record<string, unknown>): ParsedNotesDocument {
  if (value.version !== NOTES_DOCUMENT_VERSION || value.engine !== "blocksuite" ||
      value.engineVersion !== NOTES_ENGINE_VERSION) {
    return { kind: "unsupported", reason: "This Notes document version or engine is not supported." };
  }
  const summary = value.summary;
  if (!exactKeys(value, ["type", "version", "engine", "engineVersion", "update", "summary", "legacyContent"]) ||
      !isCanonicalNotesUpdate(value.update) || !record(summary) ||
      !exactKeys(summary, ["text", "blockCount", "shapeCount"]) ||
      typeof summary.text !== "string" || summary.text.length > MAX_NOTES_SUMMARY_CHARS ||
      ![summary.blockCount, summary.shapeCount].every((count) =>
        typeof count === "number" && Number.isSafeInteger(count) && count >= 0 && count <= MAX_NOTES_MODEL_COUNT) ||
      (value.legacyContent !== undefined && typeof value.legacyContent !== "string")) {
    return { kind: "invalid", reason: "The Notes document is malformed or exceeds its limits." };
  }
  if (typeof value.legacyContent === "string") {
    try {
      const legacy: unknown = JSON.parse(value.legacyContent);
      if (record(legacy) && legacy.type === NOTES_DOCUMENT_TYPE) {
        return { kind: "invalid", reason: "A retained legacy note cannot contain another canvas document." };
      }
    } catch { /* Plain legacy text is retained without normalization. */ }
  }
  return { kind: "canvas", document: value as NotesDocumentV1 };
}

export function parseNotesDocument(content: string | null | undefined): ParsedNotesDocument {
  if (content == null || content.trim() === "") return { kind: "empty" };
  if (content.length > MAX_NOTES_DOCUMENT_CHARS) {
    return { kind: "invalid", reason: "Notes too large (max 1 MB)." };
  }
  let value: unknown;
  try { value = JSON.parse(content); }
  catch {
    if (content.trimStart().startsWith("{") && /"type"\s*:\s*"walkthru-notes"/.test(content)) {
      return { kind: "invalid", reason: "The Notes document could not be read." };
    }
    return { kind: "legacy", format: "plain-text", content };
  }
  if (record(value) && value.type === NOTES_DOCUMENT_TYPE) return canvasDocument(value);
  if (record(value) && value.type === "doc" && Array.isArray(value.content)) {
    return { kind: "legacy", format: "tiptap", content };
  }
  if (record(value) || Array.isArray(value)) {
    return { kind: "unsupported", reason: "This note format is not supported." };
  }
  return { kind: "legacy", format: "plain-text", content };
}

export function serializeNotesDocument(document: NotesDocumentV1): string {
  const serialized = JSON.stringify(document);
  const parsed = parseNotesDocument(serialized);
  if (parsed.kind !== "canvas") {
    throw new TypeError("reason" in parsed ? parsed.reason : "Invalid Notes document.");
  }
  return serialized;
}

/** Unknown structures, media and canvas snapshots require explicit deletion. */
export function isNotesDocumentEmpty(content: string | null | undefined): boolean {
  const parsed = parseNotesDocument(content);
  if (parsed.kind === "empty") return true;
  if (parsed.kind !== "legacy" || parsed.format !== "tiptap") return false;
  const root: unknown = JSON.parse(parsed.content);
  if (!record(root) || !Array.isArray(root.content)) return false;
  const stack: unknown[] = [...root.content];
  let visited = 0;
  const emptyContainers = new Set(["paragraph", "heading", "blockquote", "bulletList", "orderedList", "listItem", "taskList", "taskItem"]);
  while (stack.length) {
    const node = stack.pop();
    if (++visited > MAX_NOTES_MODEL_COUNT || !record(node) || typeof node.type !== "string") return false;
    if (node.type === "text") {
      if (typeof node.text !== "string" || node.text.trim() !== "") return false;
    } else if (node.type !== "hardBreak" && !emptyContainers.has(node.type)) return false;
    if (record(node.attrs) && node.type === "taskItem" && node.attrs.checked === true) return false;
    if (node.content !== undefined) {
      if (!Array.isArray(node.content)) return false;
      if (stack.length + node.content.length > MAX_NOTES_MODEL_COUNT) return false;
      for (const child of node.content) stack.push(child);
    }
  }
  return true;
}

/** Returns semantic text only; unsupported/invalid serialized data never leaks. */
export function notesDocumentPlainText(content: string | null | undefined): string {
  const parsed = parseNotesDocument(content);
  if (parsed.kind === "canvas") return parsed.document.summary.text;
  if (parsed.kind !== "legacy") return "";
  if (parsed.format === "plain-text") return parsed.content.slice(0, MAX_NOTES_SUMMARY_CHARS);
  const root: unknown = JSON.parse(parsed.content);
  if (!record(root) || !Array.isArray(root.content)) return "";
  const pieces: string[] = [], stack: unknown[] = [...root.content].reverse();
  let length = 0, visited = 0;
  while (stack.length && length < MAX_NOTES_SUMMARY_CHARS && visited++ < MAX_NOTES_MODEL_COUNT) {
    const node = stack.pop();
    if (!record(node)) continue;
    if (node.type === "text" && typeof node.text === "string") {
      pieces.push(node.text); length += node.text.length;
    } else if (node.type === "hardBreak") { pieces.push("\n"); length++; }
    if (Array.isArray(node.content)) {
      if (node.type !== "text" && pieces.length && pieces.at(-1) !== "\n") { pieces.push("\n"); length++; }
      if (stack.length + node.content.length > MAX_NOTES_MODEL_COUNT) break;
      for (let i = node.content.length - 1; i >= 0; i--) stack.push(node.content[i]);
    }
  }
  return pieces.join("").trim().slice(0, MAX_NOTES_SUMMARY_CHARS);
}

/** Stable projection of a decoded blocks Y.Map.toJSON() snapshot. */
export function notesBlockSnapshotSummary(blocks: unknown): NotesDocumentV1["summary"] {
  if (!record(blocks)) throw new TypeError("Invalid Notes block snapshot.");
  const ids = Object.keys(blocks).sort(), pieces: string[] = [];
  const orderedIds: string[] = [], seen = new Set<string>();
  const pendingIds = ids.filter((id) => record(blocks[id]) && blocks[id]["sys:flavour"] === "affine:page").reverse();
  while (pendingIds.length) {
    const id = pendingIds.pop()!;
    if (seen.has(id) || !record(blocks[id])) continue;
    seen.add(id); orderedIds.push(id);
    const children = blocks[id]["sys:children"];
    if (Array.isArray(children)) for (let i = children.length - 1; i >= 0; i--) {
      if (typeof children[i] === "string" && Object.hasOwn(blocks, children[i])) pendingIds.push(children[i]);
    }
  }
  for (const id of ids) if (!seen.has(id)) orderedIds.push(id);
  let shapeCount = 0, length = 0, visited = 0;
  for (const id of orderedIds) {
    const block = blocks[id];
    if (!record(block)) throw new TypeError("Invalid Notes block snapshot.");
    if (block["prop:elements"] !== undefined) {
      shapeCount += Object.keys(notesSurfaceElementsSnapshot(block["prop:elements"])).length;
    }
    const stack = orderedBlockProperties(block).reverse()
      .map((key) => ({ key, value: block[key] }));
    while (stack.length) {
      const entry = stack.pop()!;
      if (++visited > MAX_NOTES_MODEL_COUNT * 4) throw new TypeError("Notes snapshot exceeds its limits.");
      const isText = ["text", "title", "prop:text", "prop:title"].includes(entry.key) ||
        /^prop:cells\.[^.]+\.text$/.test(entry.key);
      if (isText && typeof entry.value === "string") {
        if (entry.value.trim() && length < MAX_NOTES_SUMMARY_CHARS) {
          const text = entry.value.slice(0, MAX_NOTES_SUMMARY_CHARS - length);
          pieces.push(text); length += text.length + 1;
        }
      } else if (record(entry.value)) {
        for (const key of Object.keys(entry.value).sort().reverse()) stack.push({ key, value: entry.value[key] });
      } else if (Array.isArray(entry.value)) {
        for (let i = entry.value.length - 1; i >= 0; i--) stack.push({ key: String(i), value: entry.value[i] });
      }
    }
  }
  if (ids.length > MAX_NOTES_MODEL_COUNT || shapeCount > MAX_NOTES_MODEL_COUNT) {
    throw new TypeError("Notes snapshot exceeds its limits.");
  }
  return { text: pieces.join("\n").slice(0, MAX_NOTES_SUMMARY_CHARS), blockCount: ids.length, shapeCount };
}

/** Exact JSON projection of the native surface's Boxed<Y.Map> container. */
export function notesSurfaceElementsSnapshot(value: unknown): Record<string, unknown> {
  if (!record(value) || Object.keys(value).length !== 2 ||
      !exactKeys(value, ["type", "value"]) || value.type !== NOTES_NATIVE_BOX_TYPE || !record(value.value)) {
    throw new TypeError("The Notes surface element container is malformed.");
  }
  return value.value;
}

function orderedBlockProperties(block: Record<string, unknown>): string[] {
  const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  const cellOrder = (key: string) => {
    const match = /^prop:cells\.([^:]+):([^.]+)\.text$/.exec(key);
    if (!match) return null;
    return [block[`prop:rows.${match[1]}.order`] ?? match[1], block[`prop:columns.${match[2]}.order`] ?? match[2]];
  };
  return Object.keys(block).filter((key) => key.startsWith("prop:")).sort((a, b) => {
    if (a === "prop:title") return b === a ? 0 : -1;
    if (b === "prop:title") return 1;
    const ca = cellOrder(a), cb = cellOrder(b);
    if (ca && cb) return order(String(ca[0]), String(cb[0])) || order(String(ca[1]), String(cb[1])) || order(a, b);
    return order(a, b);
  });
}

export const NOTES_MEDIA_MAX_BYTES = 100 * 1024 * 1024;
export const NOTES_MEDIA_MAX_REFERENCES = 100;
export const NOTES_MEDIA_SOURCE_PATTERN = /^walkthru-media:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const NOTES_MEDIA_TYPES = new Set([
  "image/avif", "image/gif", "image/heic", "image/heif", "image/jpeg", "image/png", "image/webp",
  "video/mp4", "video/quicktime", "video/webm", "video/x-m4v",
  "audio/aac", "audio/mp4", "audio/mpeg", "audio/wav", "audio/webm", "audio/x-m4a",
]);
export type NotesMediaKind = "photo" | "video" | "audio";
export type NotesMediaAccessReference = { ref: string; kind: NotesMediaKind; retainedOnly?: boolean };
export function isNotesMediaSourceId(value: unknown): value is string {
  return typeof value === "string" && NOTES_MEDIA_SOURCE_PATTERN.test(value);
}
export function notesMediaKindForType(type: unknown): NotesMediaKind | null {
  if (typeof type !== "string" || !NOTES_MEDIA_TYPES.has(type)) return null;
  return type.startsWith("image/") ? "photo" : type.startsWith("video/") ? "video" : "audio";
}
export function validNotesMediaName(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 255 && !/[\u0000-\u001f\u007f]/.test(value);
}
