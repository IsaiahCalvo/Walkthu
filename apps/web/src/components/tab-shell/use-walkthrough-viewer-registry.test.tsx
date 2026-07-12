// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";

describe("useWalkthroughViewerRegistry", () => {
  beforeEach(() => {
    window.__walkthroughPayloadRegistry = new Map();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    window.__walkthroughPayloadRegistry = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("warms a cold viewer with the initial detail payload", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ details: makeDetails("walk-1") }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useWalkthroughViewerRegistry());

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/details?level=initial",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.viewerRegistry.size).toBe(1);
  });

  it("removes closed payloads from both registries", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const { result } = renderHook(() => useWalkthroughViewerRegistry());
    const details = makeDetails("walk-1");

    act(() => {
      window.__walkthroughPayloadRegistry?.set(details.id, details);
      dispatchWalkthroughEvent("walkthrough.payload", details);
    });
    await waitFor(() => {
      expect(result.current.viewerRegistry.size).toBe(1);
    });

    act(() => result.current.closeWalkthroughViewer(details.id));

    expect(result.current.viewerRegistry.size).toBe(0);
    expect(window.__walkthroughPayloadRegistry?.has(details.id)).toBe(false);
  });

  it("does not resurrect a viewer when a pending warm resolves after close", async () => {
    let resolveFetch: (response: Response) => void = () => {
      throw new Error("warm request was not started");
    };
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useWalkthroughViewerRegistry());

    let warmPromise: Promise<void>;
    act(() => {
      warmPromise = result.current.warmWalkthrough("walk-1");
    });
    act(() => result.current.closeWalkthroughViewer("walk-1"));
    resolveFetch(
      new Response(JSON.stringify({ details: makeDetails("walk-1") }), {
        status: 200,
      }),
    );
    await act(async () => {
      await warmPromise!;
    });

    expect(result.current.viewerRegistry.size).toBe(0);
    expect(window.__walkthroughPayloadRegistry?.has("walk-1")).toBe(false);
  });
});

function makeDetails(id: string): WalkthroughDetails {
  return {
    id,
    name: "Walkthrough",
    address: null,
    status: "ready",
    updated_at: "2026-07-09T00:00:00.000Z",
    owner_id: "user-1",
    detailLevel: "initial",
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
