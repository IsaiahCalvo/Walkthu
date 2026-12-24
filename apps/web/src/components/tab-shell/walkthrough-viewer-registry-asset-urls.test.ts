import { describe, expect, it, vi } from "vitest";
import type {
  FloorAssetRecord,
  MediaRecord,
  NodeTypeRecord,
  WalkthroughDetails,
} from "@/lib/walkthroughs";
import {
  applyRefreshedAssetUrls,
  collectExpiringAssetStoragePaths,
  MAX_ASSET_URL_REFRESH_TIMER_MS,
  MIN_ASSET_URL_REFRESH_TIMER_MS,
  nextAssetUrlRefreshDelayMs,
  refreshWalkthroughViewerAssetUrls,
} from "./walkthrough-viewer-registry-asset-urls";

describe("walkthrough viewer registry asset URLs", () => {
  it("renews more than 100 links in several requests, and keeps what came back when one fails (#814)", async () => {
    const paths = Array.from({ length: 250 }, (_, index) => `media/${index}.jpg`);
    const sizes: number[] = [];
    const answer = (failAt: number) => vi.fn(async (_url: unknown, init?: RequestInit) => {
      const { storagePaths } = JSON.parse(String(init?.body)) as { storagePaths: string[] };
      sizes.push(storagePaths.length);
      if (sizes.length === failAt) return new Response(null, { status: 503 });
      return Response.json({
        urls: storagePaths.map((storagePath) => ({
          storagePath,
          signedUrl: `https://signed.test/${storagePath}`,
          signedUrlExpiresAt: "2026-05-30T13:00:00.000Z",
        })),
      });
    }) as unknown as typeof fetch;

    expect(await refreshWalkthroughViewerAssetUrls("walk-1", paths, answer(0))).toHaveLength(250);
    expect(sizes).toEqual([100, 100, 50]);

    sizes.length = 0;
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await refreshWalkthroughViewerAssetUrls("walk-1", paths, answer(2))).toHaveLength(100);
    sizes.length = 0;
    await expect(refreshWalkthroughViewerAssetUrls("walk-1", paths, answer(1))).rejects.toThrow("503");
  });

  it("collects storage-backed asset URLs that are expired or near expiry", () => {
    const nowMs = Date.parse("2026-05-30T12:00:00.000Z");
    const details = makeDetails({
      floors: [
        {
          id: "floor-1",
          name: "Floor 1",
          level_index: 0,
          active_asset_id: "asset-1",
          floor_assets: [
            makeFloorAsset({
              storage_path: "floors/near-expiry.jpg",
              signedUrl: "https://signed.test/floors/near-expiry.jpg",
              signedUrlExpiresAt: "2026-05-30T12:05:00.000Z",
            }),
            makeFloorAsset({
              id: "asset-pdf",
              format: "pdf",
              storage_path: "floors/source.pdf",
              signedUrl:
                "/storage/v1/object/sign/walkthrough-assets/floors/source.pdf?token=signed",
              signedUrlExpiresAt: "2026-05-30T12:00:30.000Z",
            }),
            makeFloorAsset({
              id: "asset-pdf-fresh",
              format: "pdf",
              storage_path: "floors/fresh.pdf",
              signedUrl:
                "/storage/v1/object/sign/walkthrough-assets/floors/fresh.pdf?token=signed",
              signedUrlExpiresAt: "2026-05-30T12:04:00.000Z",
            }),
          ],
        },
      ],
      mediaAssets: [
        makeMedia({
          storage_path: "media/fresh.jpg",
          signedUrl: "https://signed.test/media/fresh.jpg",
          signedUrlExpiresAt: "2026-05-30T13:00:00.000Z",
        }),
        makeMedia({
          id: "media-legacy",
          storage_path: "media/legacy.jpg",
          signedUrl: "https://signed.test/media/legacy.jpg",
          signedUrlExpiresAt: null,
        }),
      ],
      nodeTypes: [
        makeNodeType({
          icon_storage_path: "icons/expired.svg",
          iconSignedUrl: "https://signed.test/icons/expired.svg",
          iconSignedUrlExpiresAt: "2026-05-30T11:59:00.000Z",
        }),
      ],
    });

    expect(collectExpiringAssetStoragePaths(details, nowMs)).toEqual([
      "floors/near-expiry.jpg",
      "floors/source.pdf",
      "media/legacy.jpg",
      "icons/expired.svg",
    ]);
  });

  it("bounds the next expiry check without scheduling empty registries", () => {
    const nowMs = Date.parse("2026-05-30T12:00:00.000Z");
    const details = makeDetails({
      floors: [
        {
          id: "floor-1",
          name: "Floor 1",
          level_index: 0,
          active_asset_id: "asset-pdf",
          floor_assets: [
            makeFloorAsset({
              id: "asset-pdf",
              format: "pdf",
              signedUrl:
                "/storage/v1/object/sign/walkthrough-assets/floors/source.pdf?token=signed",
              signedUrlExpiresAt: "2026-05-30T12:05:00.000Z",
            }),
          ],
        },
      ],
    });

    expect(nextAssetUrlRefreshDelayMs([details], nowMs)).toBe(
      MAX_ASSET_URL_REFRESH_TIMER_MS,
    );
    expect(
      nextAssetUrlRefreshDelayMs(
        [details],
        Date.parse("2026-05-30T12:04:30.000Z"),
      ),
    ).toBe(MIN_ASSET_URL_REFRESH_TIMER_MS);
    expect(nextAssetUrlRefreshDelayMs([], nowMs)).toBeNull();
  });

  it("applies refreshed URLs across detail asset copies", () => {
    const media = makeMedia({
      storage_path: "media/photo.jpg",
      signedUrl: "https://old.test/media/photo.jpg",
      signedUrlExpiresAt: "2026-05-30T12:00:00.000Z",
    });
    const nodeType = makeNodeType({
      icon_storage_path: "icons/pin.svg",
      iconSignedUrl: "https://old.test/icons/pin.svg",
      iconSignedUrlExpiresAt: "2026-05-30T12:00:00.000Z",
    });
    const details = makeDetails({
      floors: [
        {
          id: "floor-1",
          name: "Floor 1",
          level_index: 0,
          active_asset_id: "asset-1",
          floor_assets: [
            makeFloorAsset({
              storage_path: "floors/plan.jpg",
              signedUrl: "https://old.test/floors/plan.jpg",
              signedUrlExpiresAt: "2026-05-30T12:00:00.000Z",
            }),
          ],
        },
      ],
      mediaAssets: [media],
      nodeMedia: { "node-1": [media] },
      nodeTypes: [nodeType],
      templates: [
        {
          id: "template-1",
          name: "Template",
          description: null,
          nodeTypes: [nodeType],
        },
      ],
    });

    const updated = applyRefreshedAssetUrls(details, [
      {
        storagePath: "floors/plan.jpg",
        signedUrl: "https://new.test/floors/plan.jpg",
        signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
      },
      {
        storagePath: "media/photo.jpg",
        signedUrl: "https://new.test/media/photo.jpg",
        signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
      },
      {
        storagePath: "icons/pin.svg",
        signedUrl: "https://new.test/icons/pin.svg",
        signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
      },
    ]);

    expect(updated).not.toBe(details);
    expect(updated.floors[0]?.floor_assets[0]?.signedUrl).toBe(
      "https://new.test/floors/plan.jpg",
    );
    expect(updated.mediaAssets[0]?.signedUrl).toBe(
      "https://new.test/media/photo.jpg",
    );
    expect(updated.nodeMedia["node-1"]?.[0]?.signedUrl).toBe(
      "https://new.test/media/photo.jpg",
    );
    expect(updated.nodeTypes[0]?.iconSignedUrl).toBe(
      "https://new.test/icons/pin.svg",
    );
    expect(updated.templates[0]?.nodeTypes[0]?.iconSignedUrl).toBe(
      "https://new.test/icons/pin.svg",
    );
  });

  it("posts refresh requests to the walkthrough asset URL endpoint", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          urls: [
            {
              storagePath: "media/photo.jpg",
              signedUrl: "https://signed.test/media/photo.jpg",
              signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
            },
          ],
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    await expect(
      refreshWalkthroughViewerAssetUrls(
        "walkthrough 1",
        ["media/photo.jpg"],
        fetchImpl,
      ),
    ).resolves.toEqual([
      {
        storagePath: "media/photo.jpg",
        signedUrl: "https://signed.test/media/photo.jpg",
        signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
      },
    ]);

    expect(fetchImpl).toHaveBeenCalledWith(
      "/api/walkthroughs/walkthrough%201/asset-urls",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ storagePaths: ["media/photo.jpg"] }),
      }),
    );
  });
});

function makeDetails(
  overrides: Partial<WalkthroughDetails> = {},
): WalkthroughDetails {
  return {
    id: "walkthrough-1",
    name: "Walkthrough",
    address: null,
    status: "review",
    updated_at: "2026-05-30T12:00:00.000Z",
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
    ...overrides,
  };
}

function makeFloorAsset(
  overrides: Partial<FloorAssetRecord> = {},
): FloorAssetRecord {
  return {
    id: "asset-1",
    kind: "source",
    format: "jpeg",
    storage_path: "floors/plan.jpg",
    original_filename: "plan.jpg",
    width: 100,
    height: 100,
    signedUrl: "https://signed.test/floors/plan.jpg",
    signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaRecord> = {}): MediaRecord {
  return {
    id: "media-1",
    kind: "photo",
    node_id: "node-1",
    captured_at_ms: 0,
    storage_path: "media/photo.jpg",
    created_during_recording_id: null,
    createdDuringRecordingStartedAt: null,
    signedUrl: "https://signed.test/media/photo.jpg",
    signedUrlExpiresAt: "2026-05-31T12:00:00.000Z",
    ...overrides,
  };
}

function makeNodeType(
  overrides: Partial<NodeTypeRecord> = {},
): NodeTypeRecord {
  return {
    id: "node-type-1",
    template_id: null,
    walkthrough_id: null,
    name: "Pin",
    color: null,
    fill_color: null,
    text_color: null,
    glyph: null,
    icon_storage_path: null,
    icon_mode: null,
    icon_offset_x: null,
    icon_offset_y: null,
    icon_scale: null,
    iconSignedUrl: null,
    iconSignedUrlExpiresAt: null,
    ...overrides,
  };
}
