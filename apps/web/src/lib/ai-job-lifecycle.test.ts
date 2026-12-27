import { describe, expect, it } from "vitest";
import {
  AI_JOB_SURFACES,
  canRetryAiJob,
  canTransitionAiJobStatus,
  getAiJobPresentation,
  getAiJobPresentationState,
  getAiOutputFreshness,
  isTerminalAiJobStatus,
  normalizeProviderFailure,
  shouldSupersedeGeneratedOutput,
} from "./ai-job-lifecycle";

describe("ai job lifecycle status transitions", () => {
  it("reserves transcript cleaning with its own presentation contract", () => {
    expect(AI_JOB_SURFACES).toContain("transcript_cleaning");

    const presentation = getAiJobPresentation({
      surface: "transcript_cleaning",
      job: { status: "running" },
    });
    expect(presentation.label).toBe("Cleaning transcript");
  });

  it("classifies only final statuses as terminal", () => {
    expect(isTerminalAiJobStatus("queued")).toBe(false);
    expect(isTerminalAiJobStatus("running")).toBe(false);
    expect(isTerminalAiJobStatus("retrying")).toBe(false);
    expect(isTerminalAiJobStatus("succeeded")).toBe(true);
    expect(isTerminalAiJobStatus("failed")).toBe(true);
    expect(isTerminalAiJobStatus("canceled")).toBe(true);
    expect(isTerminalAiJobStatus("superseded")).toBe(true);
  });

  it("allows the durable happy path and retry loop", () => {
    expect(canTransitionAiJobStatus("queued", "running")).toBe(true);
    expect(canTransitionAiJobStatus("running", "retrying")).toBe(true);
    expect(canTransitionAiJobStatus("retrying", "running")).toBe(true);
    expect(canTransitionAiJobStatus("running", "succeeded")).toBe(true);
  });

  it("does not reopen terminal jobs except to mark older work superseded", () => {
    expect(canTransitionAiJobStatus("succeeded", "running")).toBe(false);
    expect(canTransitionAiJobStatus("failed", "running")).toBe(false);
    expect(canTransitionAiJobStatus("canceled", "running")).toBe(false);
    expect(canTransitionAiJobStatus("succeeded", "superseded")).toBe(true);
  });
});

describe("canRetryAiJob", () => {
  it("allows automatic retries only while attempts remain", () => {
    expect(
      canRetryAiJob(
        {
          status: "retrying",
          attempts: 1,
          maxAttempts: 3,
          errorCode: "provider_timeout",
        },
        { mode: "automatic" },
      ),
    ).toBe(true);

    expect(
      canRetryAiJob(
        {
          status: "retrying",
          attempts: 3,
          maxAttempts: 3,
          errorCode: "provider_timeout",
        },
        { mode: "automatic" },
      ),
    ).toBe(false);
  });

  it("keeps hard input and access failures out of retry affordances", () => {
    expect(canRetryAiJob({ status: "failed", errorCode: "invalid_input" })).toBe(
      false,
    );
    expect(canRetryAiJob({ status: "failed", errorCode: "quota_exceeded" })).toBe(
      false,
    );
  });

  it("allows a manual retry for failed transient work even after max attempts", () => {
    expect(
      canRetryAiJob({
        status: "failed",
        attempts: 3,
        maxAttempts: 3,
        errorCode: "provider_timeout",
      }),
    ).toBe(true);
  });

  it("does not retry successful, canceled, or superseded jobs", () => {
    expect(canRetryAiJob({ status: "succeeded" })).toBe(false);
    expect(canRetryAiJob({ status: "canceled" })).toBe(false);
    expect(canRetryAiJob({ status: "superseded" })).toBe(false);
  });
});

describe("getAiOutputFreshness", () => {
  it("returns missing when no generated output exists", () => {
    expect(getAiOutputFreshness({ output: null })).toBe("missing");
  });

  it("keeps output current when recorded source identity still matches", () => {
    expect(
      getAiOutputFreshness({
        output: {
          sourceHash: "hash-a",
          sourceRevision: 3,
          providerProfile: "premium-fast",
        },
        currentSource: {
          sourceHash: "hash-a",
          sourceRevision: 3,
          providerProfile: "premium-fast",
        },
      }),
    ).toBe("current");
  });

  it("marks output stale when the current source changes", () => {
    expect(
      getAiOutputFreshness({
        output: {
          sourceHash: "hash-a",
          sourceRevision: 3,
        },
        currentSource: {
          sourceHash: "hash-b",
          sourceRevision: 3,
        },
      }),
    ).toBe("stale");
  });

  it("treats missing recorded source identity as stale when current identity is known", () => {
    expect(
      getAiOutputFreshness({
        output: {},
        currentSource: {
          sourceHash: "hash-a",
        },
      }),
    ).toBe("stale");
  });

  it("honors durable stale and superseded markers", () => {
    expect(
      getAiOutputFreshness({
        output: { sourceHash: "hash-a", staleAt: "2026-05-01T00:00:00Z" },
        currentSource: { sourceHash: "hash-a" },
      }),
    ).toBe("stale");

    expect(
      getAiOutputFreshness({
        output: {
          sourceHash: "hash-a",
          supersededAt: "2026-05-01T00:00:00Z",
        },
        currentSource: { sourceHash: "hash-a" },
      }),
    ).toBe("superseded");
  });
});

describe("AI job presentation state", () => {
  it("maps no job and no output to not requested", () => {
    expect(getAiJobPresentationState({ outputFreshness: "missing" })).toBe(
      "not_requested",
    );
  });

  it("keeps active regeneration status separate from stale visible output", () => {
    const presentation = getAiJobPresentation({
      surface: "transcription",
      job: { status: "running" },
      outputFreshness: "stale",
    });

    expect(presentation.state).toBe("running");
    expect(presentation.outputFreshness).toBe("stale");
    expect(presentation.showsOutput).toBe(true);
    expect(presentation.disablesPrimaryAction).toBe(true);
    expect(presentation.label).toBe("Transcribing");
  });

  it("maps succeeded stale meeting notes to the stale UI state", () => {
    const presentation = getAiJobPresentation({
      surface: "meeting_notes",
      job: { status: "succeeded" },
      outputFreshness: "stale",
    });

    expect(presentation.state).toBe("stale");
    expect(presentation.label).toBe("Summary may be out of date");
    expect(presentation.canRetry).toBe(false);
  });

  it("shows retryable TTS failures without hiding the previous playable output", () => {
    const presentation = getAiJobPresentation({
      surface: "tts",
      job: { status: "failed", errorCode: "provider_timeout" },
      outputFreshness: "current",
    });

    expect(presentation.state).toBe("failed");
    expect(presentation.label).toBe("Speech generation failed");
    expect(presentation.canRetry).toBe(true);
    expect(presentation.showsOutput).toBe(true);
  });
});

describe("generated output superseding", () => {
  it("supersedes older output only after a different replacement job succeeds", () => {
    expect(
      shouldSupersedeGeneratedOutput({
        existingOutput: { generationJobId: "job-1" },
        replacementJob: { id: "job-2", status: "succeeded" },
      }),
    ).toBe(true);

    expect(
      shouldSupersedeGeneratedOutput({
        existingOutput: { generationJobId: "job-1" },
        replacementJob: { id: "job-2", status: "running" },
      }),
    ).toBe(false);

    expect(
      shouldSupersedeGeneratedOutput({
        existingOutput: { generationJobId: "job-1" },
        replacementJob: { id: "job-1", status: "succeeded" },
      }),
    ).toBe(false);
  });

  it("does not supersede output already marked superseded", () => {
    expect(
      shouldSupersedeGeneratedOutput({
        existingOutput: {
          generationJobId: "job-1",
          supersededAt: "2026-05-01T00:00:00Z",
        },
        replacementJob: { id: "job-2", status: "succeeded" },
      }),
    ).toBe(false);
  });
});

describe("normalizeProviderFailure", () => {
  it("normalizes transient provider failures into safe retryable errors", () => {
    expect(
      normalizeProviderFailure({
        kind: "rate_limited",
        providerName: "deepgram",
        providerRequestId: "req-1",
      }),
    ).toEqual({
      errorCode: "provider_rate_limited",
      errorMessage: "Our AI service is busy. Try again in a moment.",
      retryable: true,
      automaticRetryable: true,
      providerName: "deepgram",
      providerRequestId: "req-1",
    });
  });

  it("maps HTTP failures without leaking provider payload details", () => {
    expect(normalizeProviderFailure({ statusCode: 503 })).toMatchObject({
      errorCode: "provider_5xx",
      automaticRetryable: true,
    });

    const invalidOutput = normalizeProviderFailure({
      kind: "invalid_provider_output",
    });
    expect(invalidOutput.retryable).toBe(false);
    expect(invalidOutput.errorMessage).toBe(
      "Our AI service sent back something we couldn’t use. Try again.",
    );
  });

  it.each([
    ["anchor_unresolved", "The requested source could not be found."],
    ["blank_source", "There is no text to process."],
  ])(
    "preserves safe non-retryable lifecycle code %s",
    (kind, errorMessage) => {
      expect(normalizeProviderFailure({ kind })).toMatchObject({
        errorCode: kind,
        errorMessage,
        retryable: false,
        automaticRetryable: false,
      });
    },
  );

  it.each(["constructor", "__proto__"])(
    "rejects inherited failure catalog key %s",
    (kind) => {
      const normalized = normalizeProviderFailure({ kind });

      expect(normalized).toMatchObject({
        errorCode: "unknown",
        errorMessage: "Something went wrong on our side. Try again.",
      });
      expect(typeof normalized.errorMessage).toBe("string");
    },
  );
});
