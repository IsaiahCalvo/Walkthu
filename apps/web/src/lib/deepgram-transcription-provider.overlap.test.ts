import { describe, expect, it, vi } from "vitest";
import { normalizeTranscriptCues } from "@walkthrough/shared";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";

async function cuesFor(utterances: Array<Record<string, unknown>>) {
  const provider = vi.fn(async () => new Response(JSON.stringify({
    results: {
      channels: [{ alternatives: [{ transcript: utterances.map((u) => u.transcript).join(" ") }] }],
      utterances,
    },
  })));
  const result = await transcribeWithDeepgram({
    blob: new Blob(["synthetic audio"], { type: "audio/webm" }),
    durationMs: 60_000,
    env: { DEEPGRAM_API_KEY: "mock-fixture-value" },
    fetchImpl: provider,
  });
  if (!result.ok) throw new Error(result.reason);
  return normalizeTranscriptCues(result.segments ?? []);
}

describe("Deepgram untimed lines between overlapping timed neighbours (#631 recheck)", () => {
  it("keeps one untimed line between two speakers who talk over each other", async () => {
    const cues = await cuesFor([
      { start: 10, end: 14, transcript: "Front entry has two readers.", speaker: 0 },
      { transcript: "Check the strike." },
      { start: 12, end: 13, transcript: "Yes, both.", speaker: 1 },
    ]);
    expect(cues.map((cue) => cue.text)).toEqual([
      "Front entry has two readers.",
      "Check the strike.",
      "Yes, both.",
    ]);
    expect(cues[0]).toMatchObject({ startMs: 10_000, endMs: 14_000 });
    expect(cues[2]).toMatchObject({ startMs: 12_000, endMs: 13_000 });
  });

  it("keeps a run of untimed lines in order inside the overlap", async () => {
    const cues = await cuesFor([
      { start: 20, end: 26, transcript: "Rear panel." },
      { transcript: "Hallway one." },
      { transcript: "Hallway two." },
      { start: 22, end: 24, transcript: "Stair door." },
      { start: 30, end: 31, transcript: "Roof hatch." },
    ]);
    expect(cues.map((cue) => cue.text)).toEqual([
      "Rear panel.",
      "Hallway one.",
      "Hallway two.",
      "Stair door.",
      "Roof hatch.",
    ]);
  });
});
