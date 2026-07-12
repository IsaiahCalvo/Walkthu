import { describe, expect, it } from "vitest";
import { AI_JOB_STATUSES, AI_JOB_SURFACES } from "./index";

describe("shared AI job contract", () => {
  it("exports durable statuses and reserved surfaces", () => {
    expect(AI_JOB_STATUSES).toEqual([
      "queued",
      "running",
      "retrying",
      "succeeded",
      "failed",
      "canceled",
      "superseded",
    ]);
    expect(AI_JOB_SURFACES).toEqual([
      "transcription",
      "transcript_cleaning",
      "meeting_notes",
      "tts",
    ]);
  });
});
