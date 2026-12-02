import { expect, it, vi } from "vitest";
import { buildEvenTranscriptCues } from "@walkthrough/shared";
import { transcribeWithDeepgram } from "./deepgram-transcription-provider";

it("uses Deepgram's real line times for speech on opposite sides of a long gap", async () => {
  const provider = vi.fn(async () => new Response(JSON.stringify({
    results: {
      channels: [{ alternatives: [{ transcript: "Front entry. Rear panel." }] }],
      utterances: [
        { start: 2, end: 3, transcript: "Front entry." },
        { start: 90, end: 91, transcript: "Rear panel." },
      ],
    },
  })));
  const result = await transcribeWithDeepgram({
    blob: new Blob(["synthetic audio"], { type: "audio/webm" }),
    durationMs: 120_000,
    env: { DEEPGRAM_API_KEY: "mock-fixture-value" },
    fetchImpl: provider,
  });
  expect(provider).toHaveBeenCalledOnce();
  if (!result.ok) throw new Error(result.reason);

  const savedCues = result.segments?.length
    ? result.segments
    : buildEvenTranscriptCues({ text: result.text, durationMs: 120_000 });
  expect(savedCues.map(({ startMs, text }) => ({ startMs, text }))).toEqual([
    { startMs: 2000, text: "Front entry." },
    { startMs: 90_000, text: "Rear panel." },
  ]);
});
