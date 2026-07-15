import { describe, expect, it, vi } from "vitest";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareRows,
} from "./public-share-assembler";
import type { StorageUrlSigner } from "./storage-urls";

describe("public share read-model assembler", () => {
  it("normalizes token-bound RPC bundle rows", () => {
    const bundle = rowsFromPublicShareBundle({
      link_created_at: "2026-05-30T00:00:00Z",
      link_expires_at: null,
      walkthrough: {
        id: "walk-1",
        name: "Shared walkthrough",
        address: null,
        status: "review",
        updated_at: "2026-05-30T00:00:00Z",
        owner_id: "owner-1",
      },
      floors: null,
      nodes: null,
      media_assets: null,
      notes: null,
      audio_recordings: null,
      transcripts: null,
      action_items: null,
      imported_pdf_annotation_edits: [
        {
          walkthrough_id: PUBLIC_WALKTHROUGH,
          floor_id: PUBLIC_FLOOR,
          asset_id: PUBLIC_ASSET,
          source_asset_id: PUBLIC_ASSET,
          page_index: 0,
          source_annotation_id: "ink-1",
          left_pct: 0.1,
          top_pct: 0.1,
          width_pct: 0.2,
          height_pct: 0.2,
          rotation_deg: 0,
          hidden: false,
          revision: 1,
          updated_at: "2026-07-14T12:00:00.000Z",
        },
      ],
    });

    expect(bundle).toEqual({
      linkMeta: {
        createdAt: "2026-05-30T00:00:00Z",
        expiresAt: null,
      },
      rows: {
        walkthrough: {
          id: "walk-1",
          name: "Shared walkthrough",
          address: null,
          status: "review",
          updated_at: "2026-05-30T00:00:00Z",
          owner_id: "owner-1",
        },
        floors: [],
        nodes: [],
        mediaAssets: [],
        notes: [],
        audioRecordings: [],
        transcripts: [],
        actionItems: [],
        importedPdfAnnotationEdits: [
          expect.objectContaining({ source_annotation_id: "ink-1" }),
        ],
      },
    });
  });

  it("rejects empty public share bundle rows", () => {
    expect(rowsFromPublicShareBundle(null)).toBeNull();
    expect(
      rowsFromPublicShareBundle({
        link_created_at: null,
        link_expires_at: null,
        walkthrough: null,
        floors: [],
        nodes: [],
        media_assets: [],
        notes: [],
        audio_recordings: [],
        transcripts: [],
        action_items: [],
      }),
    ).toBeNull();
  });

  it("assembles the readonly public payload and keeps unsupported fields empty", async () => {
    const signedMediaUrl = vi.fn(
      async (path: string) => `https://signed.test/${path}`,
    );
    const details = await assemblePublicShareDetails({
      rows: {
        walkthrough: {
          id: PUBLIC_WALKTHROUGH,
          name: "Shared walkthrough",
          address: "100 Main St",
          status: "review",
          updated_at: "2026-05-01T00:00:00Z",
          owner_id: "owner-1",
        },
        floors: [
          {
            id: "floor-1",
            name: "Floor 1",
            level_index: 0,
            active_asset_id: "asset-1",
            floor_assets: [
              makeFloorAsset("asset-1", "floors/plan.pdf", "pdf"),
              makeFloorAsset("asset-2", "floors/plan.png", "png"),
            ],
          },
        ],
        nodes: [
          {
            id: "node-1",
            floor_id: "floor-1",
            title: "Door",
            page_index: 2,
            x_pct: 0.25,
            y_pct: 0.75,
            updated_at: "2026-05-03T00:00:00Z",
          },
        ],
        mediaAssets: [
          makeMedia("media-1", "photo", "node-1", "media/photo.jpg"),
          makeMedia("media-2", "audio", "node-1", "media/audio.m4a"),
          makeMedia("media-3", "video", null, "media/global.mp4"),
        ],
        notes: [
          makeNote("note-old", "node-1", "Old note", "2026-05-01T00:00:00Z"),
          makeNote("note-new", "node-1", "New note", "2026-05-04T00:00:00Z"),
          makeNote(
            "walk-note",
            null,
            "Walkthrough note",
            "2026-05-02T00:00:00Z",
          ),
        ],
        audioRecordings: [
          {
            id: "recording-active",
            duration_ms: null,
            storage_path: null,
            started_at: "2026-05-05T00:00:00Z",
            ended_at: null,
          },
          {
            id: "recording-complete",
            duration_ms: 1200,
            storage_path: "audio/complete.m4a",
            started_at: "2026-05-04T00:00:00Z",
            ended_at: "2026-05-04T00:02:00Z",
            paused_at: null,
            paused_duration_ms: 25,
          },
        ],
        transcripts: [
          {
            id: "transcript-1",
            recording_id: "recording-complete",
            kind: "cleaned",
            storage_path: "transcripts/cleaned.txt",
            created_at: "2026-05-04T00:03:00Z",
          },
        ],
        actionItems: [
          {
            id: "action-1",
            transcript_id: "transcript-1",
            title: "Follow up",
            status: "open",
            created_at: "2026-05-04T00:04:00Z",
          },
        ],
        importedPdfAnnotationEdits: [
          {
            walkthrough_id: PUBLIC_WALKTHROUGH,
            floor_id: PUBLIC_FLOOR,
            asset_id: PUBLIC_ASSET,
            source_asset_id: PUBLIC_ASSET,
            page_index: 2,
            source_annotation_id: "ink-1",
            left_pct: 0.1,
            top_pct: 0.2,
            width_pct: 0.3,
            height_pct: 0.2,
            rotation_deg: 0,
            hidden: false,
            revision: 2,
            updated_at: "2026-07-14T12:00:00.000Z",
          },
        ],
      },
      signer: { signedMediaUrl } satisfies Pick<
        StorageUrlSigner,
        "signedMediaUrl"
      >,
    });

    expect(details.id).toBe(PUBLIC_WALKTHROUGH);
    expect(
      details.floors[0]?.floor_assets.map((asset) => asset.signedUrl),
    ).toEqual([
      "https://signed.test/floors/plan.pdf",
      "https://signed.test/floors/plan.png",
    ]);
    expect(details.nodes[0]).toMatchObject({
      id: "node-1",
      pageIndex: 2,
      xPct: 0.25,
      yPct: 0.75,
    });
    expect(details.nodeMedia["node-1"]?.map((media) => media.id)).toEqual([
      "media-1",
    ]);
    expect(details.nodeAudio["node-1"]?.map((media) => media.id)).toEqual([
      "media-2",
    ]);
    expect(details.globalMedia.map((media) => media.id)).toEqual(["media-3"]);
    expect(details.nodeNotes["node-1"]?.id).toBe("note-new");
    expect(details.walkthroughNotes?.id).toBe("walk-note");
    expect(details.activeRecording).toBeNull();
    expect(details.latestCompletedRecording).toBeNull();
    expect(details.audioRecordings).toEqual([]);
    expect(details.transcripts).toEqual([]);
    expect(details.hasCleanedTranscript).toBe(false);
    expect(details.actionItems).toHaveLength(0);
    expect(details.shares).toEqual([]);
    expect(details.nodeTypes).toEqual([]);
    expect(details.templates).toEqual([]);
    expect(details.transcriptCues).toEqual([]);
    expect(details.transcriptInsights).toEqual([]);
    expect(details.audioRanges).toEqual([]);
    expect(details.annotationsByPage).toEqual({});
    expect(details.importedPdfAnnotationEditsByAssetPage).toEqual({
      [`${PUBLIC_ASSET}:2`]: [
        expect.objectContaining({
          walkthroughId: PUBLIC_WALKTHROUGH,
          floorId: PUBLIC_FLOOR,
          assetId: PUBLIC_ASSET,
          sourceId: "ink-1",
          revision: 2,
        }),
      ],
    });
    expect(signedMediaUrl).toHaveBeenCalledWith("floors/plan.pdf");
    expect(signedMediaUrl).toHaveBeenCalledWith("media/photo.jpg");
  });

  it("starts public floor and media signing together so storage can batch them", async () => {
    const resolvers = new Map<string, (url: string) => void>();
    const signedMediaUrl = vi.fn(
      (path: string) =>
        new Promise<string>((resolve) => {
          resolvers.set(path, resolve);
        }),
    );

    const promise = assemblePublicShareDetails({
      rows: makeRows({
        floors: [
          {
            id: "floor-1",
            name: "Floor 1",
            level_index: 0,
            active_asset_id: "asset-1",
            floor_assets: [makeFloorAsset("asset-1", "floors/plan.png", "png")],
          },
        ],
        mediaAssets: [
          makeMedia("media-1", "photo", "node-1", "media/photo.jpg"),
        ],
      }),
      signer: { signedMediaUrl } satisfies Pick<
        StorageUrlSigner,
        "signedMediaUrl"
      >,
    });

    await Promise.resolve();

    expect(signedMediaUrl.mock.calls.map(([path]) => path).sort()).toEqual([
      "floors/plan.png",
      "media/photo.jpg",
    ]);

    for (const [path, resolve] of resolvers) {
      resolve(`https://signed.test/${path}`);
    }

    const details = await promise;
    expect(details.floors[0]?.floor_assets[0]?.signedUrl).toBe(
      "https://signed.test/floors/plan.png",
    );
    expect(details.mediaAssets[0]?.signedUrl).toBe(
      "https://signed.test/media/photo.jpg",
    );
  });

  it("maps a token-scoped raster child onto the source PDF and hides the child", async () => {
    const signedMediaUrl = vi.fn(
      async (path: string) => `/api/shared/token-1/asset?path=${path}`,
    );
    const details = await assemblePublicShareDetails({
      rows: makeRows({
        floors: [
          {
            id: "floor-1",
            name: "Floor 1",
            level_index: 0,
            active_asset_id: "pdf-1",
            floor_assets: [
              makeFloorAsset("pdf-1", "floors/plan.pdf", "pdf"),
              {
                id: "preview-1",
                kind: "raster",
                format: "jpeg",
                storage_path: "floors/first-page.jpg",
                original_filename: "first-page.jpg",
                width: 1224,
                height: 1584,
                source_asset_id: "pdf-1",
              },
              {
                id: "pdf-raster-1",
                kind: "raster",
                format: "pdf",
                storage_path: "floors/imported-edit.pdf",
                original_filename: "imported-edit.pdf",
                width: null,
                height: null,
                source_asset_id: "pdf-1",
              },
              {
                id: "jpeg-raster-1",
                kind: "raster",
                format: "jpeg",
                storage_path: "floors/rendered-page-2.jpg",
                original_filename: "rendered-page-2.jpg",
                width: 800,
                height: 600,
                source_asset_id: "pdf-1",
              },
            ],
          },
        ],
      }),
      signer: { signedMediaUrl } satisfies Pick<
        StorageUrlSigner,
        "signedMediaUrl"
      >,
    });

    expect(details.floors[0]?.floor_assets.map((asset) => asset.id)).toEqual([
      "pdf-1",
      "pdf-raster-1",
      "jpeg-raster-1",
    ]);
    expect(details.floors[0]?.floor_assets[0]?.preview).toEqual({
      assetId: "preview-1",
      url: "/api/shared/token-1/asset?path=floors/first-page.jpg",
      width: 1224,
      height: 1584,
    });
  });
});

const PUBLIC_WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const PUBLIC_FLOOR = "22222222-2222-4222-8222-222222222222";
const PUBLIC_ASSET = "33333333-3333-4333-8333-333333333333";

function makeRows(overrides: Partial<PublicShareRows> = {}): PublicShareRows {
  return {
    walkthrough: {
      id: "walk-1",
      name: "Shared walkthrough",
      address: null,
      status: "review",
      updated_at: "2026-05-01T00:00:00Z",
      owner_id: "owner-1",
    },
    floors: [],
    nodes: [],
    mediaAssets: [],
    notes: [],
    audioRecordings: [],
    transcripts: [],
    actionItems: [],
    ...overrides,
  };
}

function makeFloorAsset(id: string, storagePath: string, format: string) {
  return {
    id,
    kind: "source",
    format,
    storage_path: storagePath,
    original_filename: storagePath.split("/").at(-1) ?? storagePath,
    width: 100,
    height: 100,
  };
}

function makeMedia(
  id: string,
  kind: "photo" | "video" | "audio",
  nodeId: string | null,
  storagePath: string,
) {
  return {
    id,
    kind,
    node_id: nodeId,
    captured_at_ms: 100,
    storage_path: storagePath,
  };
}

function makeNote(
  id: string,
  nodeId: string | null,
  text: string,
  updatedAt: string,
) {
  return {
    id,
    node_id: nodeId,
    floor_id: null,
    walkthrough_id: "walk-1",
    input_kind: "typed",
    text,
    updated_at: updatedAt,
  };
}
