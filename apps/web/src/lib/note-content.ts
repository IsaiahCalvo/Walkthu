// Node notes are stored as a TipTap JSON document, but older rows and notes
// written on the phone are plain text. Opening one of those must show the
// text, never throw (a throw here took down the whole viewer).
export type TipTapDoc = { type: "doc"; content: unknown[] };

export function plainTextToTipTapDoc(text: string): TipTapDoc {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return {
    type: "doc",
    content: lines.map((line) =>
      line.length > 0
        ? { type: "paragraph", content: [{ type: "text", text: line }] }
        : { type: "paragraph" },
    ),
  };
}

/** Parse stored note text into editor content: TipTap JSON when it is one,
 * else the plain text as paragraphs. Empty gives null. */
export function parseNoteContent(content: string | null | undefined): object | null {
  if (!content) return null;
  const trimmed = content.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && (parsed as { type?: unknown }).type === "doc") {
        return parsed as object;
      }
    } catch {
      // Not JSON after all: fall through and show it as text.
    }
  }
  return plainTextToTipTapDoc(content);
}
