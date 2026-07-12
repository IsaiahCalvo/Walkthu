// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughMount } from "./walkthrough-mount";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.__walkthroughPayloadRegistry?.clear();
});

describe("WalkthroughMount", () => {
  it("shows the viewer-shaped skeleton and delivers fetched details", async () => {
    const details = walkthroughDetails();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ details }), { status: 200 }),
    );
    const payloadListener = vi.fn();
    window.addEventListener("walkthrough.payload", payloadListener);

    render(<WalkthroughMount walkthroughId={details.id} />);

    expect(screen.getByLabelText("Loading walkthrough")).toBeTruthy();
    await waitFor(() =>
      expect(window.__walkthroughPayloadRegistry?.get(details.id)).toEqual(details),
    );
    expect(fetch).toHaveBeenCalledWith(
      `/api/walkthroughs/${details.id}/details?level=initial`,
      { signal: expect.any(AbortSignal) },
    );
    await waitFor(() => expect(payloadListener).toHaveBeenCalled());
    window.removeEventListener("walkthrough.payload", payloadListener);
  });

  it("shows a not-found state for inaccessible walkthroughs", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(null, { status: 404 }),
    );

    render(<WalkthroughMount walkthroughId="missing" />);

    expect(await screen.findByText("Walkthrough not found")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("retries transient failures", async () => {
    const details = walkthroughDetails();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details }), { status: 200 }),
      );

    render(<WalkthroughMount walkthroughId={details.id} />);

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(window.__walkthroughPayloadRegistry?.get(details.id)).toEqual(details),
    );
  });

  it("aborts the detail request when unmounted", () => {
    let requestSignal: AbortSignal | undefined;
    vi.spyOn(globalThis, "fetch").mockImplementationOnce((_url, init) => {
      requestSignal = init?.signal ?? undefined;
      return new Promise(() => {});
    });

    const view = render(<WalkthroughMount walkthroughId="walk-1" />);
    view.unmount();

    expect(requestSignal?.aborted).toBe(true);
  });
});

function walkthroughDetails() {
  return {
    id: "walk-1",
    name: "Walkthrough",
    address: null,
    status: "draft",
    updated_at: "2026-07-09T00:00:00Z",
    owner_id: "user-1",
    floors: [],
    shares: [],
    nodes: [],
    nodeTypes: [],
    templates: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    transcriptCues: [],
    transcriptInsights: [],
    actionItems: [],
    nodeMedia: [],
    nodeAudio: [],
    globalMedia: [],
    nodeNotes: [],
    walkthroughNotes: [],
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
    detailLevel: "initial" as const,
  };
}
