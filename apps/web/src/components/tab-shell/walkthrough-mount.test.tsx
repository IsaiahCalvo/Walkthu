// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WalkthroughMount } from "./walkthrough-mount";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.__walkthroughPayloadRegistry?.clear();
});

describe("WalkthroughMount", () => {
  it("shows the viewer-shaped shell before initial details resolve", async () => {
    let resolveRequest: (response: Response) => void = () => {
      throw new Error("request did not start");
    };
    vi.spyOn(globalThis, "fetch").mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        }),
    );

    render(<WalkthroughMount walkthroughId="walk-1" />);

    expect(screen.getByLabelText("Loading walkthrough")).toBeTruthy();
    expect(
      screen.getByTestId("pdf-first-page-preview").getAttribute("src"),
    ).toBe("/api/walkthroughs/walk-1/first-page-preview");
    expect(fetch).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/details?level=initial",
      { signal: expect.any(AbortSignal) },
    );

    resolveRequest(
      new Response(JSON.stringify({ details: walkthroughDetails() }), {
        status: 200,
      }),
    );
    await waitFor(() =>
      expect(window.__walkthroughPayloadRegistry?.get("walk-1")).toEqual(
        walkthroughDetails(),
      ),
    );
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
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: walkthroughDetails() }), {
          status: 200,
        }),
      );

    render(<WalkthroughMount walkthroughId="walk-1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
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
    detailLevel: "initial" as const,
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
    nodeMedia: {},
    nodeAudio: {},
    globalMedia: [],
    nodeNotes: {},
    walkthroughNotes: null,
    activeRecording: null,
    latestCompletedRecording: null,
    hasCleanedTranscript: false,
    audioRanges: [],
    annotationsByPage: {},
  };
}
