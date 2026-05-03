import { extractActionItemTitles } from "./transcription";

export type MeetingActionItem = {
  owner: string | null;
  title: string;
  due: string | null;
};

export type MeetingIntelligence = {
  summary: string;
  talkingPoints: string[];
  actionItems: MeetingActionItem[];
  nextSteps: string[];
};

export function parseMeetingIntelligenceJson(raw: string): MeetingIntelligence {
  const parsed = JSON.parse(raw) as Record<string, unknown>;
  return {
    summary: cleanString(parsed.summary) || "No summary generated.",
    talkingPoints: cleanStringArray(parsed.talkingPoints),
    actionItems: cleanActionItems(parsed.actionItems),
    nextSteps: cleanStringArray(parsed.nextSteps),
  };
}

export function buildFallbackMeetingIntelligence(
  transcript: string,
): MeetingIntelligence {
  const sentences = splitSentences(transcript);
  const actionTitles = extractActionItemTitles(transcript);
  const actionTitleSet = new Set(actionTitles.map((title) => title.toLowerCase()));
  const talkingPoints = sentences
    .filter((sentence) => !actionTitleSet.has(stripPunctuation(sentence).toLowerCase()))
    .slice(0, 8);

  return {
    summary: sentences.slice(0, 2).join(" ") || "No summary generated.",
    talkingPoints,
    actionItems: actionTitles.map((title) => ({
      owner: null,
      title,
      due: null,
    })),
    nextSteps: actionTitles.slice(0, 5),
  };
}

export function meetingIntelligencePrompt(transcript: string): string {
  return [
    "You are producing Zoom-style walkthrough notes for a field documentation app.",
    "Return only valid JSON with this shape:",
    '{"summary":"short paragraph","talkingPoints":["point"],"actionItems":[{"owner":"name or null","title":"task","due":"date or null"}],"nextSteps":["step"]}',
    "Focus on concrete technical decisions, open questions, customer confirmations, risks, owners, and next steps.",
    "Do not invent facts. If an owner or due date is not stated, use null.",
    "",
    "Transcript:",
    transcript,
  ].join("\n");
}

function cleanActionItems(raw: unknown): MeetingActionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as Record<string, unknown>;
      const title = cleanString(record.title);
      if (!title) return null;
      return {
        owner: cleanString(record.owner) || null,
        title,
        due: cleanString(record.due) || null,
      };
    })
    .filter((item): item is MeetingActionItem => item !== null);
}

function cleanStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(cleanString).filter(Boolean).slice(0, 20);
}

function cleanString(raw: unknown): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => stripPunctuation(sentence).trim())
    .filter(Boolean);
}

function stripPunctuation(text: string): string {
  return text.replace(/[.!?]+$/g, "").trim();
}
