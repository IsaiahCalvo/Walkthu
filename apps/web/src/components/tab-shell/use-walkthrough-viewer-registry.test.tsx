// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import { useWalkthroughViewerRegistry } from "./use-walkthrough-viewer-registry";
import {refreshCopiedPageContent} from "@/components/viewer/refresh-copied-page-content";
import {dispatchWalkthroughEvent} from "@/lib/walkthrough-events";

describe("useWalkthroughViewerRegistry", () => {
  it("updates a renamed cached viewer without replacing its unsaved local state", () => {
    const original = {...makeDetails("walk-1"), detailLevel:"full" as const};
    window.__walkthroughPayloadRegistry = new Map([[original.id, original]]);
    const {result} = renderHook(() => useWalkthroughViewerRegistry({tabs:[]}));
    act(() => dispatchWalkthroughEvent("walkthrough.renamed", {walkthroughId:original.id,name:"Renamed drawing"}));
    expect(result.current.viewerRegistry.get(original.id)?.name).toBe("Renamed drawing");
    expect(result.current.viewerRegistry.get(original.id)?.nodes).toBe(original.nodes);
    expect(window.__walkthroughPayloadRegistry.get(original.id)?.name).toBe("Renamed drawing");
  });
  it("refreshes copied nodes and notes in an already mounted full viewer",async()=>{
    const original={...makeDetails("walk-1"),detailLevel:"full" as const};window.__walkthroughPayloadRegistry=new Map([[original.id,original]]);
    const {result}=renderHook(()=>useWalkthroughViewerRegistry({tabs:[]}));
    const refreshed={...original,nodes:[{id:"copied-node",floor_id:"floor",pageIndex:1000001,xPct:.2,yPct:.3,title:"Copied",nodeTypeId:null,created_during_recording_id:null,updated_at:"2026-10-17T00:00:00Z"}],nodeNotes:{"copied-node":{id:"copied-note",node_id:"copied-node",floor_id:"floor",walkthrough_id:original.id,input_kind:"typed" as const,text:"Latest saved note",updated_at:"2026-10-17T00:00:00Z"}}};
    act(()=>dispatchWalkthroughEvent("walkthrough.content.refreshed",refreshed));
    expect(result.current.viewerRegistry.get(original.id)?.nodes[0]?.id).toBe("copied-node");expect(result.current.viewerRegistry.get(original.id)?.nodeNotes["copied-node"].text).toBe("Latest saved note");
  });
  it("commits renewed PDF payloads before copy refresh returns to view restoration", async () => {
    const original = {
      ...makeDetailsWithPdf({ signedUrl: "/old.pdf", signedUrlExpiresAt: "2099-01-01T00:00:00Z" }),
      detailLevel: "full" as const,
    };
    const others = Array.from({ length: 4 }, (_, index) => ({
      ...makeDetails(`other-${index}`), detailLevel: "full" as const,
    }));
    window.__walkthroughPayloadRegistry = new Map(
      [original, ...others].map((details) => [details.id, details]),
    );
    const { result } = renderHook(() => useWalkthroughViewerRegistry({ tabs: [] }));
    const refreshed = {
      ...original,
      floors: original.floors.map((floor) => ({
        ...floor,
        floor_assets: floor.floor_assets.map((asset) => ({ ...asset, signedUrl: "/renewed.pdf" })),
      })),
    };
    vi.stubGlobal("fetch", vi.fn(async () =>
      new Response(JSON.stringify({ details: refreshed }), { status: 200 }),
    ));
    await act(async () => {
      expect(await refreshCopiedPageContent(original.id)).toBe(true);
      // This is the point at which the order hook starts restoring the page.
      expect(result.current.viewerRegistry.get(original.id)?.floors[0].floor_assets[0].signedUrl).toBe("/renewed.pdf");
    });
    for (const other of others) expect(result.current.viewerRegistry.get(other.id)).toBe(other);
  });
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

  it("starts audited saved content immediately for the active viewer without waiting four seconds", async () => {
    vi.useFakeTimers();
    const initial = makeDetails("walk-1");
    const full = {...initial, detailLevel: "full" as const};
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({details: initial})))
      .mockResolvedValueOnce(new Response(JSON.stringify({details: full})));
    vi.stubGlobal("fetch", fetchMock);
    const {result} = renderHook(() => useWalkthroughViewerRegistry({activeWalkthroughId: "walk-1"}));
    await act(async () => {await result.current.warmWalkthrough("walk-1");});
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/walkthroughs/walk-1/details?level=full", expect.objectContaining({signal: expect.any(AbortSignal)}));
    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe("full");
    await act(async () => {await vi.advanceTimersByTimeAsync(4000);});
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("promotes a previously warmed tab on activation and deduplicates its pending full request", async () => {
    vi.useFakeTimers();
    let complete!: (response: Response) => void;
    const initial = makeDetails("walk-1");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({details: initial})))
      .mockImplementationOnce(() => new Promise<Response>(resolve => {complete = resolve;}));
    vi.stubGlobal("fetch", fetchMock);
    const {result, rerender} = renderHook(({active}: {active: string | null}) => useWalkthroughViewerRegistry({activeWalkthroughId: active}), {initialProps: {active: null as string | null}});
    await act(async () => {await result.current.warmWalkthrough("walk-1");});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    rerender({active: "walk-1"});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await act(async () => {await vi.advanceTimersByTimeAsync(4000);});
    expect(fetchMock).toHaveBeenCalledTimes(2);
    act(() => result.current.closeWalkthroughViewer("walk-1"));
    complete(new Response(JSON.stringify({details: {...initial, detailLevel: "full"}})));
    await act(async () => {await Promise.resolve();});
    expect(result.current.viewerRegistry.has("walk-1")).toBe(false);
  });

  it("keeps the content audit gate when promoting active details", async () => {
    const initial = makeDetails("walk-1");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({details: initial})))
      .mockResolvedValueOnce(new Response(JSON.stringify({details: {...initial, detailLevel: "full", nodeContentAuditComplete: false}}))));
    const {result} = renderHook(() => useWalkthroughViewerRegistry({activeWalkthroughId: "walk-1"}));
    await act(async () => {await result.current.warmWalkthrough("walk-1");});
    expect(result.current.viewerRegistry.get("walk-1")?.detailLevel).toBe("initial");
    expect(result.current.viewerLoadErrors.get("walk-1")?.stage).toBe("full");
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
