import type { MeetingDocumentJson, MeetingNoteSection } from "@walkthrough/shared";

export function cleanMeetingSections(raw: unknown): MeetingNoteSection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((section) => {
      if (!section || typeof section !== "object") return null;
      const record = section as Record<string, unknown>;
      const title = typeof record.title === "string" ? record.title.trim() : "";
      if (!title) return null;
      const body = typeof record.body === "string" ? record.body.trim() : "";
      return {
        title,
        kind: typeof record.kind === "string" && record.kind.trim()
          ? record.kind.trim()
          : "adaptive",
        ...(body ? { body } : {}),
        items: Array.isArray(record.items)
          ? record.items.filter(
              (item): item is string =>
                typeof item === "string" && item.trim().length > 0,
            )
          : [],
      };
    })
    .filter((section): section is MeetingNoteSection => section !== null);
}

export function cleanMeetingDocumentJson(raw: unknown): MeetingDocumentJson {
  if (!raw || typeof raw !== "object") return { type: "doc", content: [] };
  const record = raw as Record<string, unknown>;
  if (record.type !== "doc" || !Array.isArray(record.content)) {
    return { type: "doc", content: [] };
  }
  return {
    type: "doc",
    content: record.content.filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === "object",
    ),
  };
}
