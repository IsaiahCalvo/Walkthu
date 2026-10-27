import type { TextMarkupKind } from "@/lib/annotation-text-markup";

// Survey leaves word-mark bodies transparent to native Text Select drags.
// Selection handles stay on their own surface; redaction hit behavior stays put.
export function wordMarkupTakesPointer(activeTool: string, kind?: TextMarkupKind | null) {
  return activeTool !== "text-select" || !kind || kind === "redact";
}
