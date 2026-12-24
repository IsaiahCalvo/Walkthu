// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { addWalkthroughEventListener, dispatchWalkthroughEvent } from "@/lib/walkthrough-events";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";

describe("useWalkthroughViewerRegistry", () => {
  beforeEach(() => {
    window.__walkthroughPayloadRegistry = new Map();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.__walkthroughPayloadRegistry = undefined;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("warms a cold viewer with only the initial details path", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ details: makeDetails("walk-1") }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/details?level=initial",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.viewerRegistry.size).toBe(1);
  });

  it("tracks an initial failure and retries it with backoff", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: makeDetails("walk-1") }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });

    expect(result.current.viewerRegistry.size).toBe(0);
    expect(result.current.viewerLoadErrors.get("walk-1")?.stage).toBe(
      "initial",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.viewerRegistry.has("walk-1")).toBe(true);
    expect(result.current.viewerLoadErrors.has("walk-1")).toBe(false);
  });

  it("drops a background tab whose walk is not found and never warms it again (#359)", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const closed: string[] = [];
    const removeClose = addWalkthroughEventListener("walkthrough.close", (event) => {
      if (event.detail) closed.push(event.detail.walkthroughId);
    });
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [], activeWalkthroughId: "walk-open" }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-gone");
    });
    // A passing database error also answers 404, so the usual retries run first.
    expect(closed).toEqual([]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(closed).toEqual(["walk-gone"]);
    expect(result.current.viewerLoadErrors.has("walk-gone")).toBe(false);

    await act(async () => {
      await result.current.warmWalkthrough("walk-gone");
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    removeClose();
  });

  it("keeps the open tab of a walk that is not found, so its screen says why", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const closed: string[] = [];
    const removeClose = addWalkthroughEventListener("walkthrough.close", (event) => {
      if (event.detail) closed.push(event.detail.walkthroughId);
    });
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [], activeWalkthroughId: "walk-gone" }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-gone");
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(closed).toEqual([]);

    // "Try again" asks the server once more.
    await act(async () => {
      await result.current.retryWalkthrough("walk-gone");
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    removeClose();
  });

  it("says at once that a walk is in Archive, and asks again when its tab is pressed again", async () => {
    const fetchMock = vi.fn(async () => Response.json({ reason: "archived" }, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(
      ({ active }: { active: string | null }) =>
        useWalkthroughViewerRegistry({ tabs: [], activeWalkthroughId: active }),
      { initialProps: { active: "walk-1" as string | null } },
    );
    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    expect(result.current.goneWalkthroughs.get("walk-1")).toBe("archived");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    rerender({ active: null });
    await act(async () => rerender({ active: "walk-1" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("puts away an open page when its document moves to Archive, and opens it again once restored", async () => {
    let archived = false;
    const fetchMock = vi.fn(async () =>
      archived
        ? Response.json({ reason: "archived" }, { status: 404 })
        : Response.json({ details: makeDetails("walk-1") }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const closed = vi.fn();
    const removeClose = addWalkthroughEventListener("walkthrough.close", closed);
    const { result, rerender } = renderHook(
      ({ active }: { active: string | null }) =>
        useWalkthroughViewerRegistry({ tabs: [], activeWalkthroughId: active }),
      { initialProps: { active: null as string | null } },
    );
    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    expect(result.current.viewerRegistry.has("walk-1")).toBe(true);

    archived = true;
    act(() => dispatchWalkthroughEvent("walkthrough.archived", { walkthroughId: "walk-1" }));
    expect(result.current.viewerRegistry.has("walk-1")).toBe(false);
    expect(result.current.goneWalkthroughs.get("walk-1")).toBe("archived");
    // The background warm leaves it alone, so the tab stays for an Undo.
    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(closed).not.toHaveBeenCalled();

    archived = false;
    await act(async () => rerender({ active: "walk-1" }));
    expect(result.current.goneWalkthroughs.has("walk-1")).toBe(false);
    expect(result.current.viewerRegistry.has("walk-1")).toBe(true);
    removeClose();
  });

  it("does not resurrect a viewer when a pending warm resolves after close", async () => {
    let resolveFetch: (response: Response) => void = () => {
      throw new Error("warm request was not started");
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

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

  it("defers full secondary details until the first viewer stage is mounted", async () => {
    vi.useFakeTimers();
    const initial = makeDetails("walk-1");
    const full: WalkthroughDetails = {
      ...initial,
      detailLevel: "full",
      notes: [
        {
          id: "note-1",
          node_id: null,
          floor_id: null,
          walkthrough_id: "walk-1",
          input_kind: "rich_text",
          text: "Loaded later",
          updated_at: "2026-07-09T00:00:00.000Z",
        },
      ],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: initial }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: full }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe(
      "initial",
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/walkthroughs/walk-1/details?level=full",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe(
      "full",
    );
    expect(result.current.viewerRegistry.get("walk-1")?.notes).toHaveLength(1);
  });

  it("asks only for what an open walk still lacks once its plans are here (KAL-982)", async () => {
    vi.useFakeTimers();
    const floors = [{ id: "floor-1", floor_assets: [] }] as unknown as WalkthroughDetails["floors"];
    const initial = { ...makeDetails("walk-1"), floors };
    const { floors: _floors, nodes: _nodes, nodeTypes: _types, templates: _templates, ...others } = initial;
    const rest = { ...others, detailLevel: "rest", mediaAssets: [{ id: "photo-1" }] };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ details: initial }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ details: rest }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => useWalkthroughViewerRegistry({ tabs: [] }));

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    expect(fetchMock.mock.calls[1]![0]).toBe("/api/walkthroughs/walk-1/details?level=rest");
    const walk = result.current.viewerRegistry.get("walk-1");
    expect(walk?.detailLevel).toBe("full");
    expect(walk?.floors).toEqual(floors);
    expect(walk?.mediaAssets).toEqual([{ id: "photo-1" }]);
    expect(window.__walkthroughPayloadRegistry?.get("walk-1")?.detailLevel).toBe("full");
    expect(result.current.viewerLoadErrors.size).toBe(0);
  });

  it("exposes full-stage failures and supports a cancellable manual retry", async () => {
    vi.useFakeTimers();
    const initial = makeDetails("walk-1");
    const full = { ...initial, detailLevel: "full" as const };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: initial }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("not json", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: full }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    expect(result.current.viewerLoadErrors.get("walk-1")?.stage).toBe("full");
    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe(
      "initial",
    );

    await act(async () => {
      await result.current.retryWalkthrough("walk-1");
    });

    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe(
      "full",
    );
    expect(result.current.viewerLoadErrors.has("walk-1")).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects an incomplete full payload instead of hydrating empty content", async () => {
    vi.useFakeTimers();
    const initial = makeDetails("walk-1");
    const incompleteFull = {
      ...initial,
      detailLevel: "full" as const,
      nodeContentAuditComplete: false,
      notes: [],
      mediaAssets: [],
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: initial }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ details: incompleteFull }), {
          status: 200,
        }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });

    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe(
      "initial",
    );
    expect(result.current.viewerLoadErrors.get("walk-1")?.stage).toBe("full");
  });

  it("cancels a queued full-stage retry when the viewer closes", async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ details: makeDetails("walk-1") }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {
      await result.current.warmWalkthrough("walk-1");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(result.current.viewerLoadErrors.get("walk-1")?.stage).toBe("full");
    expect(result.current.mountedViewerEntries).toHaveLength(1);
    expect(window.__walkthroughPayloadRegistry?.has("walk-1")).toBe(true);

    act(() => result.current.closeWalkthroughViewer("walk-1"));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.current.viewerLoadErrors.has("walk-1")).toBe(false);
    expect(result.current.viewerRegistry.has("walk-1")).toBe(false);
    expect(result.current.mountedViewerEntries).toHaveLength(0);
    expect(window.__walkthroughPayloadRegistry?.has("walk-1")).toBe(false);
  });

  it("refreshes a signed PDF before expiry without starting a request storm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-07-13T12:00:00.000Z");
    const details = makeDetailsWithPdf({
      signedUrl: "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=old",
      signedUrlExpiresAt: "2026-07-13T12:05:00.000Z",
    });
    window.__walkthroughPayloadRegistry = new Map([[details.id, details]]);
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          urls: [
            {
              storagePath: "floors/plan.pdf",
              signedUrl:
                "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=fresh",
              signedUrlExpiresAt: "2026-07-13T12:09:00.000Z",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result, unmount } = renderHook(() =>
      useWalkthroughViewerRegistry({ tabs: [] }),
    );

    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4 * 60 * 1000);
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/asset-urls",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ storagePaths: ["floors/plan.pdf"] }),
      }),
    );
    expect(
      result.current.viewerRegistry.get("walk-1")?.floors[0]?.floor_assets[0]
        ?.signedUrl,
    ).toContain("token=fresh");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("defers signed URL refresh while hidden and catches up when visible", async () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-07-13T12:05:00.000Z");
    let visibilityState: DocumentVisibilityState = "hidden";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(
      () => visibilityState,
    );
    const details = makeDetailsWithPdf({
      signedUrl: "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=old",
      signedUrlExpiresAt: "2026-07-13T12:04:00.000Z",
    });
    window.__walkthroughPayloadRegistry = new Map([[details.id, details]]);
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ urls: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => useWalkthroughViewerRegistry({ tabs: [] }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    });
    expect(fetchMock).not.toHaveBeenCalled();

    visibilityState = "visible";
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refreshes a cached 0-floor walkthrough when reactivated and adopts loaded floors (#417)", async () => {
    const emptyCached: WalkthroughDetails = {
      ...makeDetails("walk-1"),
      detailLevel: "full",
      floors: [],
    };
    const loadedWithPlan = makeDetailsWithPdf({
      signedUrl: "/storage/v1/object/sign/walkthrough-assets/floors/plan.pdf?token=ok",
      signedUrlExpiresAt: "2026-12-01T12:00:00.000Z",
    });
    window.__walkthroughPayloadRegistry = new Map([["walk-1", emptyCached]]);
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ details: loadedWithPlan }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(
      ({ activeWalkthroughId }: { activeWalkthroughId: string | null }) =>
        useWalkthroughViewerRegistry({ tabs: [], activeWalkthroughId }),
      { initialProps: { activeWalkthroughId: null as string | null } },
    );

    expect(result.current.viewerRegistry.get("walk-1")?.floors).toHaveLength(0);

    await act(async () => {
      rerender({ activeWalkthroughId: "walk-1" });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/walkthroughs/walk-1/details?level=full",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.viewerRegistry.get("walk-1")?.floors).toHaveLength(1);
    expect(
      window.__walkthroughPayloadRegistry?.get("walk-1")?.floors,
    ).toHaveLength(1);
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
    nodeContentAuditComplete: true,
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

function makeDetailsWithPdf({
  signedUrl,
  signedUrlExpiresAt,
}: {
  signedUrl: string;
  signedUrlExpiresAt: string;
}): WalkthroughDetails {
  return {
    ...makeDetails("walk-1"),
    detailLevel: "full",
    floors: [
      {
        id: "floor-1",
        name: "Floor 1",
        level_index: 0,
        active_asset_id: "asset-1",
        floor_assets: [
          {
            id: "asset-1",
            kind: "floor_plan",
            format: "pdf",
            storage_path: "floors/plan.pdf",
            original_filename: "plan.pdf",
            width: null,
            height: null,
            signedUrl,
            signedUrlExpiresAt,
          },
        ],
      },
    ],
  };
}
