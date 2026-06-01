import { describe, expect, it } from "vitest";
import type {
  ActionItemRecord,
  AudioRecordingRecord,
  TranscriptRecord,
} from "@/lib/walkthroughs";
import {
  completedAudioRecordings,
  cueRecordsFromTranscriptEdit,
  fallbackMeetingSections,
  formatCueTime,
  formatMeetingNotesForCopy,
  getTranscriptText,
  initialRecordingIndex,
  nextRecordingIndex,
  previousRecordingIndex,
  recordsFromTranscriptionResult,
  recordingIndexAfterCompletedCountChange,
  sectionsFromDocumentJson,
  selectedRecordingForIndex,
} from "./global-workspace-model";

const actionItems: ActionItemRecord[] = [
  {
    id: "action-1",
    transcript_id: "transcript-1",
    title: "Send the report",
    status: "open",
    created_at: "2026-05-29T12:00:00Z",
  },
];

function recording(
  id: string,
  startedAt: string,
  endedAt: string | null,
): AudioRecordingRecord {
  return {
    id,
    duration_ms: endedAt ? 120_000 : null,
    storage_path: endedAt ? `${id}.webm` : null,
    started_at: startedAt,
    ended_at: endedAt,
    paused_at: null,
    paused_duration_ms: 0,
  };
}

describe("global workspace model", () => {
  it("sorts completed recordings oldest-first and initializes to the latest", () => {
    const recordings = [
      recording("new", "2026-05-29T12:00:00Z", "2026-05-29T12:05:00Z"),
      recording("active", "2026-05-29T12:10:00Z", null),
      recording("old", "2026-05-28T12:00:00Z", "2026-05-28T12:05:00Z"),
    ];
    const completed = completedAudioRecordings(recordings);

    expect(completed.map((item) => item.id)).toEqual(["old", "new"]);
    expect(initialRecordingIndex(recordings)).toBe(1);
    expect(selectedRecordingForIndex(completed, 1, null)?.id).toBe("new");
  });

  it("clamps recording index as completed recording counts change", () => {
    expect(
      recordingIndexAfterCompletedCountChange({
        previousCount: 1,
        currentCount: 2,
        currentIndex: 0,
      }),
    ).toBe(1);
    expect(
      recordingIndexAfterCompletedCountChange({
        previousCount: 2,
        currentCount: 1,
        currentIndex: 1,
      }),
    ).toBe(0);
    expect(previousRecordingIndex(0)).toBe(0);
    expect(previousRecordingIndex(2)).toBe(1);
    expect(nextRecordingIndex(0, 2)).toBe(1);
    expect(nextRecordingIndex(1, 2)).toBe(1);
  });

  it("selects transcript text by recording and transcript kind", () => {
    const transcripts: TranscriptRecord[] = [
      {
        id: "raw-1",
        recording_id: "recording-1",
        kind: "raw",
        storage_path: "raw.txt",
        text: "raw text",
        created_at: "2026-05-29T12:00:00Z",
      },
      {
        id: "cleaned-1",
        recording_id: "recording-1",
        kind: "cleaned",
        storage_path: "cleaned.txt",
        text: "cleaned text",
        created_at: "2026-05-29T12:00:00Z",
      },
    ];

    expect(getTranscriptText(transcripts, "recording-1", "cleaned")).toBe(
      "cleaned text",
    );
    expect(getTranscriptText(transcripts, "missing", "cleaned")).toBeNull();
  });

  it("creates local records from a transcription result", () => {
    const records = recordsFromTranscriptionResult({
      recordingId: "recording-1",
      createdAt: "2026-05-29T12:00:00Z",
      durationMs: 60_000,
      result: {
        rawTranscriptId: "raw-1",
        cleanedTranscriptId: "cleaned-1",
        rawText: "raw transcript",
        cleanedText: "cleaned transcript",
        actionItems: [
          {
            id: "action-1",
            title: "Follow up",
            status: "open",
            createdAt: "2026-05-29T12:01:00Z",
          },
        ],
        insightProvider: "offline",
        insightModel: "local",
        insight: {
          summary: "Summary",
          talkingPoints: ["Point"],
          sections: [],
          nextSteps: ["Next"],
          documentJson: { type: "doc", content: [] },
        },
      },
    });

    expect(records.transcripts).toMatchObject([
      { id: "raw-1", recording_id: "recording-1", kind: "raw" },
      { id: "cleaned-1", recording_id: "recording-1", kind: "cleaned" },
    ]);
    expect(records.transcriptCues.map((cue) => cue.transcript_id)).toEqual([
      "raw-1",
      "cleaned-1",
    ]);
    expect(records.actionItems).toEqual([
      {
        id: "action-1",
        transcript_id: "cleaned-1",
        title: "Follow up",
        status: "open",
        created_at: "2026-05-29T12:01:00Z",
      },
    ]);
    expect(records.transcriptInsights[0]).toMatchObject({
      id: "local-insight-cleaned-1",
      recording_id: "recording-1",
      transcript_id: "cleaned-1",
      provider: "offline",
      model: "local",
      summary: "Summary",
    });
  });

  it("maps edited transcript cues into local cue records", () => {
    const cues = cueRecordsFromTranscriptEdit({
      transcript: {
        id: "transcript-1",
        recording_id: "recording-1",
        kind: "cleaned",
        storage_path: "",
        text: "Updated",
        created_at: "2026-05-29T12:00:00Z",
      },
      cues: [
        { startMs: 0, endMs: 1_000, text: "First" },
        { startMs: 1_000, endMs: 2_000, text: "Second" },
      ],
    });

    expect(cues).toEqual([
      {
        id: "local-transcript-1-0",
        recording_id: "recording-1",
        transcript_id: "transcript-1",
        cue_index: 0,
        start_ms: 0,
        end_ms: 1_000,
        text: "First",
      },
      {
        id: "local-transcript-1-1",
        recording_id: "recording-1",
        transcript_id: "transcript-1",
        cue_index: 1,
        start_ms: 1_000,
        end_ms: 2_000,
        text: "Second",
      },
    ]);
  });

  it("formats cue times as minutes and seconds", () => {
    expect(formatCueTime(-1)).toBe("0:00");
    expect(formatCueTime(65_432)).toBe("1:05");
  });

  it("builds fallback sections and copy text", () => {
    const sections = fallbackMeetingSections({
      summary: "Scope confirmed.",
      talkingPoints: ["Kitchen needs follow-up"],
      actionItems,
      nextSteps: ["Book another walkthrough"],
    });

    expect(sections.map((section) => section.title)).toEqual([
      "Key Outcomes",
      "Discussion Notes",
      "Action Items",
      "Next Steps",
    ]);
    expect(
      formatMeetingNotesForCopy({
        summary: "Scope confirmed.",
        talkingPoints: [],
        sections: [],
        actionItems,
        nextSteps: [],
        transcript: "Transcript body",
      }),
    ).toContain("Transcript\nTranscript body");
  });

  it("parses meeting note sections from TipTap document JSON", () => {
    const sections = sectionsFromDocumentJson({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Action Items" }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "Immediate owner list." }],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "Confirm access" }],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(sections).toEqual([
      {
        title: "Action Items",
        kind: "action_items",
        body: "Immediate owner list.",
        items: ["Confirm access"],
      },
    ]);
  });
});
