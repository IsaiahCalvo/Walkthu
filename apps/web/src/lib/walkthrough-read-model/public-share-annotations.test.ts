import { beforeEach, describe, expect, it, vi } from "vitest";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { handleSharedWalkthroughDataRequest } from "@/server/page-data";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
} from "./public-share-assembler";
import type { RawAnnotation } from "./details-mappers";
import type { StorageUrlSigner } from "./storage-urls";

// These links have no password; the check itself is share-link-password-server.test.ts.
const openShareLink = vi.hoisted(() => vi.fn(async () => ({ status: "ok" as string })));
vi.mock("@/lib/share-link-password-server", () => ({ openShareLink }));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(),
}));

const createSupabaseAdminClientMock = vi.mocked(createSupabaseAdminClient);

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const OTHER_WALKTHROUGH = "99999999-9999-4999-8999-999999999999";
const FLOOR_1 = "22222222-2222-4222-8222-222222222222";
const DELETED_FLOOR = "33333333-3333-4333-8333-333333333333";
const ASSET_1 = "44444444-4444-4444-8444-444444444444";

function makeTextAnnotation(overrides: Partial<RawAnnotation> & Record<string, unknown> = {}): RawAnnotation {
  return {
    id: "ann-text-1",
    walkthrough_id: WALKTHROUGH,
    floor_id: FLOOR_1,
    page_index: 0,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.2, yPct: 0.3 },
        { xPct: 0.5, yPct: 0.4 },
      ],
      geometry: {
        type: "centerline",
        segments: [
          [
            { xPct: 0.2, yPct: 0.3 },
            { xPct: 0.5, yPct: 0.4 },
          ],
        ],
      },
      color: "#d92d20",
      opacity: 1,
      widthPx: 2,
      text: {
        kind: "text",
        value: "Verify camera clearance at Door 4.2",
        fontSizePx: 18,
      },
    },
    version: 1,
    updated_at: "2026-12-02T01:00:00.000Z",
    ...overrides,
  };
}

function makeBundleRow(overrides: Partial<PublicShareBundleRow> & Record<string, unknown> = {}): PublicShareBundleRow {
  return {
    link_created_at: "2026-12-02T00:00:00Z",
    link_expires_at: "2026-12-09T00:00:00Z",
    walkthrough: {
      id: WALKTHROUGH,
      name: "Shared site walk",
      address: "100 Main St",
      status: "review",
      updated_at: "2026-12-02T01:00:00Z",
      owner_id: "owner-1",
      page_order: [],
    },
    floors: [
      {
        id: FLOOR_1,
        name: "Floor 1",
        level_index: 0,
        active_asset_id: ASSET_1,
        floor_assets: [
          {
            id: ASSET_1,
            kind: "source",
            format: "pdf",
            storage_path: "owner-1/walkthroughs/walk-1/plan.pdf",
            original_filename: "plan.pdf",
            width: 1000,
            height: 800,
          },
        ],
      },
    ],
    nodes: [],
    media_assets: [],
    notes: [],
    audio_recordings: [],
    transcripts: [],
    action_items: [],
    imported_pdf_annotation_edits: [],
    ...overrides,
  };
}

describe("public share saved annotations (#574)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("includes saved plan markups from the public share bundle in annotationsByPage", async () => {
    const textAnnotation = makeTextAnnotation();
    const bundle = rowsFromPublicShareBundle(
      makeBundleRow({ annotations: [textAnnotation] }),
    );
    expect(bundle).not.toBeNull();

    const signer: Pick<StorageUrlSigner, "signedMediaUrl"> = {
      signedMediaUrl: vi.fn(async (path: string) => `/api/shared/tok/asset?path=${encodeURIComponent(path)}`),
    };
    const details = await assemblePublicShareDetails({
      rows: bundle!.rows,
      signer,
    });

    const pageAnnotations = details.annotationsByPage[`${FLOOR_1}:0`] ?? [];
    expect(pageAnnotations).toHaveLength(1);
    expect(pageAnnotations[0]).toMatchObject({
      id: "ann-text-1",
      walkthrough_id: WALKTHROUGH,
      floor_id: FLOOR_1,
      pageIndex: 0,
      kind: "pen",
      revision: 1,
      stroke: expect.objectContaining({
        text: expect.objectContaining({
          kind: "text",
          value: "Verify camera clearance at Door 4.2",
        }),
      }),
    });
    expect("owner_id" in pageAnnotations[0]!).toBe(false);
    expect("client_id" in pageAnnotations[0]!).toBe(false);
  });

  it("omits annotations hidden from the owner view (deleted rows, deleted floors, hidden pages, hidden layers, other walkthroughs)", async () => {
    const visible = makeTextAnnotation({ id: "ann-visible", page_index: 0 });
    const softDeleted = makeTextAnnotation({
      id: "ann-deleted",
      page_index: 0,
      deleted_at: "2026-12-02T01:05:00.000Z",
    });
    const wrongWalk = makeTextAnnotation({
      id: "ann-other-walk",
      walkthrough_id: OTHER_WALKTHROUGH,
      page_index: 0,
    });
    const deletedFloor = makeTextAnnotation({
      id: "ann-deleted-floor",
      floor_id: DELETED_FLOOR,
      page_index: 0,
    });
    const hiddenPage = makeTextAnnotation({
      id: "ann-hidden-page",
      floor_id: FLOOR_1,
      page_index: 1,
    });
    const hiddenLayer = makeTextAnnotation({
      id: "ann-hidden-layer",
      floor_id: FLOOR_1,
      page_index: 0,
      stroke: {
        ...makeTextAnnotation().stroke as Record<string, unknown>,
        layerId: "internal-layer",
      },
    });

    const bundle = rowsFromPublicShareBundle(
      makeBundleRow({
        walkthrough: {
          id: WALKTHROUGH,
          name: "Shared site walk",
          address: null,
          status: "review",
          updated_at: "2026-12-02T01:00:00Z",
          owner_id: "owner-1",
          page_order: [
            { floorId: FLOOR_1, assetId: ASSET_1, pageIndex: 1, hidden: true },
          ],
          annotation_layers: {
            layers: [
              { id: "default", name: "Default layer", visible: true },
              { id: "internal-layer", name: "Internal", visible: false },
            ],
            pdfOpacity: 1,
          },
        },
        annotations: [
          visible,
          softDeleted,
          wrongWalk,
          deletedFloor,
          hiddenPage,
          hiddenLayer,
        ],
      }),
    );

    const details = await assemblePublicShareDetails({
      rows: bundle!.rows,
      signer: { signedMediaUrl: vi.fn(async (p) => p) },
    });

    expect(Object.keys(details.annotationsByPage)).toEqual([`${FLOOR_1}:0`]);
    expect(details.annotationsByPage[`${FLOOR_1}:0`]?.map((a) => a.id)).toEqual([
      "ann-visible",
    ]);
  });

  it("serves saved annotations via /api/_page-data/shared/[token] and keeps revoked links 404", async () => {
    const textAnnotation = makeTextAnnotation();
    const from = vi.fn();
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({
        data: [makeBundleRow({ annotations: [textAnnotation] })],
        error: null,
      })),
      from,
    } as never);

    const okRes = await handleSharedWalkthroughDataRequest("live-share-token");
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as {
      details: { annotationsByPage: Record<string, Array<{ id: string; stroke: { text?: { value?: string } } }>> };
    };
    expect(body.details.annotationsByPage[`${FLOOR_1}:0`]?.[0]?.stroke.text?.value).toBe(
      "Verify camera clearance at Door 4.2",
    );
    expect(from).not.toHaveBeenCalled();

    // Revoked / missing link returns 404 and never touches tables directly.
    const revokedFrom = vi.fn();
    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({ data: [], error: null })),
      from: revokedFrom,
    } as never);
    const revokedRes = await handleSharedWalkthroughDataRequest("revoked-share-token");
    expect(revokedRes.status).toBe(404);
    expect(revokedFrom).not.toHaveBeenCalled();
  });

  it("reads nothing before the link's password is typed", async () => {
    createSupabaseAdminClientMock.mockClear();
    openShareLink.mockResolvedValueOnce({ status: "password" });
    expect((await handleSharedWalkthroughDataRequest("locked-token")).status).toBe(401);
    openShareLink.mockResolvedValueOnce({ status: "unknown" });
    expect((await handleSharedWalkthroughDataRequest("locked-token")).status).toBe(503);
    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
  });

  it("fails closed with no annotations when the RPC does not return the annotations column", async () => {
    const visible = makeTextAnnotation({ id: "ann-visible" });
    const annotationsQuery = {
      select: vi.fn(() => annotationsQuery),
      eq: vi.fn(() => annotationsQuery),
      is: vi.fn(() => annotationsQuery),
      order: vi.fn(() => annotationsQuery),
      limit: vi.fn(async () => ({ data: [visible], error: null })),
    };
    const from = vi.fn(() => annotationsQuery);

    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({
        data: [makeBundleRow()],
        error: null,
      })),
      from,
    } as never);

    const res = await handleSharedWalkthroughDataRequest("unmigrated-rpc-token");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      details: { annotationsByPage: Record<string, Array<{ id: string }>> };
    };
    expect(body.details.annotationsByPage).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });

  it("fails closed with no annotations when the old RPC is used and the layer lookup fails", async () => {
    const visible = makeTextAnnotation({ id: "ann-visible" });
    const hiddenLayer = makeTextAnnotation({
      id: "ann-hidden-layer",
      stroke: {
        ...(makeTextAnnotation().stroke as Record<string, unknown>),
        layerId: "internal-layer",
      },
    });

    const annotationsQuery = {
      select: vi.fn(() => annotationsQuery),
      eq: vi.fn(() => annotationsQuery),
      is: vi.fn(() => annotationsQuery),
      order: vi.fn(() => annotationsQuery),
      limit: vi.fn(async () => ({ data: [visible, hiddenLayer], error: null })),
    };
    const walkthroughQuery = {
      select: vi.fn(() => walkthroughQuery),
      eq: vi.fn(() => walkthroughQuery),
      is: vi.fn(() => walkthroughQuery),
      maybeSingle: vi.fn(async () => ({
        data: null,
        error: { message: "layer lookup failed" },
      })),
    };
    const from = vi.fn((table: string) =>
      table === "annotations" ? annotationsQuery : walkthroughQuery,
    );

    createSupabaseAdminClientMock.mockReturnValueOnce({
      rpc: vi.fn(async () => ({
        data: [makeBundleRow()],
        error: null,
      })),
      from,
    } as never);

    const res = await handleSharedWalkthroughDataRequest("failed-layer-lookup-token");
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      details: { annotationsByPage: Record<string, Array<{ id: string }>> };
    };
    expect(body.details.annotationsByPage).toEqual({});
    expect(from).not.toHaveBeenCalled();
  });
});
