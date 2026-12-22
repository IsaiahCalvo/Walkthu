// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TranscriptInsightRecord, TranscriptRecord } from "@/lib/walkthroughs";

const generate = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/meeting-note-actions", () => ({
  generateMeetingNotesForTranscriptAction: generate,
}));

import { useGlobalWorkspaceSummaryRetry } from "./use-global-workspace-summary-retry";

const transcript = { id: "t1", recording_id: "r1", kind: "cleaned" } as TranscriptRecord;
const insight = (over: Partial<TranscriptInsightRecord>) =>
  ({ id: "i1", recording_id: "r1", provider: "cloud", ...over }) as TranscriptInsightRecord;

function setup(props: Partial<Parameters<typeof useGlobalWorkspaceSummaryRetry>[0]> = {}) {
  const onWritten = vi.fn(async () => {});
  const initialProps = {
    walkthroughId: "w1",
    mode: "auto" as const,
    transcript,
    insight: null,
    contextLoaded: true,
    onWritten,
    ...props,
  };
  return { onWritten, ...renderHook((p) => useGlobalWorkspaceSummaryRetry(p), { initialProps }) };
}

describe("useGlobalWorkspaceSummaryRetry (#794)", () => {
  afterEach(() => {
    cleanup();
    generate.mockReset();
  });

  it.each([
    ["no Summary was written", { insight: null }, true],
    ["an old one is only the first lines", { insight: insight({ provider: "fallback" }) }, true],
    ["an engine wrote it", { insight: insight({}) }, false],
    [
      "a person edited it",
      { insight: insight({ provider: "fallback", ai: { editedAt: "2026-12-01" } as TranscriptInsightRecord["ai"] }) },
      false,
    ],
    ["there is no transcript", { transcript: null }, false],
    ["the Summary is still loading", { contextLoaded: false }, false],
  ])("when %s", (_case, props, needed) => {
    expect(setup(props).result.current.needed).toBe(needed);
  });

  it("writes it again, then loads the new one", async () => {
    generate.mockResolvedValue({ ok: true, insightId: "i2" });
    const { result, onWritten } = setup();
    act(() => result.current.onRetry());
    expect(result.current.writing).toBe(true);
    await waitFor(() => expect(onWritten).toHaveBeenCalledWith("r1"));
    expect(generate).toHaveBeenCalledWith({
      walkthroughId: "w1",
      transcriptId: "t1",
      mode: "auto",
      regenerate: true,
    });
    await waitFor(() => expect(result.current.writing).toBe(false));
  });

  it("says why it failed, and only on its own recording", async () => {
    generate.mockResolvedValue({ ok: false, reason: "AI rate limit reached. Try again later." });
    const { result, rerender, onWritten } = setup();
    act(() => result.current.onRetry());
    await waitFor(() => expect(result.current.error).toBe("AI rate limit reached. Try again later."));
    rerender({
      walkthroughId: "w1",
      mode: "auto",
      transcript: { ...transcript, id: "t2", recording_id: "r2" },
      insight: null,
      contextLoaded: true,
      onWritten,
    });
    expect(result.current.error).toBeNull();
  });
});
