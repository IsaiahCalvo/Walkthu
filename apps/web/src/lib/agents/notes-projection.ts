import { MAX_NOTES_SUMMARY_CHARS, notesDocumentPlainText, parseNotesDocument } from "@walkthrough/shared";

export type AgentNotesContent = {
  text: string | null;
  content: {
    kind: "empty" | "legacy" | "canvas" | "unavailable";
    version: 1 | null;
    blockCount: number | null;
    shapeCount: number | null;
  };
};

function looksLikeSerializedDocument(text: string): boolean {
  // Browser recovery preserves malformed editor JSON as legacy text; agents must
  // not receive its unparsed attributes through that plain-text fallback.
  return /^[{[]/.test(text.trimStart()) &&
    /[{,]\s*(?:"(?:[^"\\]|\\.)*"|(?:type|content|attrs|marks))\s*:/.test(text);
}

function safeNotesText(text: string): string | null {
  // Plain-text projections must not carry legacy markup, media capabilities or credentials.
  const sanitized = text
    .replace(/<!--[^]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[^]*?<\/\1\s*>/gi, "")
    .replace(/<\/?[A-Za-z][^>]*>|<![^>]*>/g, "")
    .replace(/(?:https?|ftp):\/\/[^\s<>"']+|(?:data|blob|javascript):[^\s<>"']+|\/storage\/v1\/[^\s<>"']+/gi, "[link omitted]")
    .replace(/\bBearer\s+[^\s"'<>]+/gi, "Bearer [credential omitted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[credential omitted]")
    .replace(/\b(access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|token)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi, "$1=[credential omitted]")
    .slice(0, MAX_NOTES_SUMMARY_CHARS)
    .trim();
  return sanitized || null;
}

export function projectAgentNotesContent(raw: string | null): AgentNotesContent {
  const parsed = parseNotesDocument(raw);
  if (parsed.kind === "canvas") {
    return {
      text: safeNotesText(notesDocumentPlainText(raw)),
      content: {
        kind: "canvas",
        version: 1,
        blockCount: parsed.document.summary.blockCount,
        shapeCount: parsed.document.summary.shapeCount,
      },
    };
  }
  const readableLegacy = parsed.kind === "legacy" &&
    (parsed.format !== "plain-text" || !looksLikeSerializedDocument(parsed.content));
  return {
    text: readableLegacy ? safeNotesText(notesDocumentPlainText(raw)) : null,
    content: {
      kind: parsed.kind === "empty" ? "empty" : readableLegacy ? "legacy" : "unavailable",
      version: null,
      blockCount: null,
      shapeCount: null,
    },
  };
}
