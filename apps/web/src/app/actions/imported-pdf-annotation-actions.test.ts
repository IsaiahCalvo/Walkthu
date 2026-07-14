import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeWalkthroughAction: vi.fn(),
  createClient: vi.fn(),
  requireUser: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

import { commitImportedPdfAnnotationEditsAction } from "./imported-pdf-annotation-actions";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";
const ACTOR = "44444444-4444-4444-8444-444444444444";
const MUTATION = "55555555-5555-4555-8555-555555555555";

const edit = {
  sourceId: "ink-1",
  box: { leftPct: 0.1, topPct: 0.1, widthPct: 0.2, heightPct: 0.2 },
  rotationDeg: 0,
  hidden: false,
  expectedRevision: 0,
};

const input = {
  walkthroughId: WALKTHROUGH,
  floorId: FLOOR,
  assetId: ASSET,
  pageIndex: 0,
  mutationId: MUTATION,
  edits: [edit],
};

let rpc: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  rpc = vi.fn(async () => ({
    data: [
      {
        status: "committed",
        asset_id: ASSET,
        source_asset_id: ASSET,
        source_id: "ink-1",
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
    error: null,
  }));
  mocks.createClient.mockResolvedValue({ rpc });
  mocks.requireUser.mockResolvedValue({ id: ACTOR });
  mocks.authorizeWalkthroughAction.mockResolvedValue({
    walkthroughId: WALKTHROUGH,
    actorId: ACTOR,
    organizationId: "org-1",
    canRead: true,
    canWrite: true,
    canManage: false,
  });
});

describe("commitImportedPdfAnnotationEditsAction", () => {
  it("rejects malformed direct action payloads before auth or database work", async () => {
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        assetId: "not-a-uuid",
      }),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit scope." });
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: [{ ...edit, rotationDeg: Number.NaN }],
      }),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit rotation." });

    expect(mocks.requireUser).not.toHaveBeenCalled();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("authorizes the current collaborator and commits one atomic flattened batch", async () => {
    await expect(
      commitImportedPdfAnnotationEditsAction(input),
    ).resolves.toEqual({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "ink-1",
          box: {
            leftPct: 0.1,
            topPct: 0.1,
            widthPct: 0.2,
            heightPct: 0.2,
          },
          rotationDeg: 0,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
      ],
    });

    expect(mocks.authorizeWalkthroughAction).toHaveBeenCalledWith({
      supabase: expect.anything(),
      userId: ACTOR,
      walkthroughId: WALKTHROUGH,
      permission: "write",
    });
    expect(rpc).toHaveBeenCalledWith("commit_imported_pdf_annotation_edits", {
      p_actor_id: ACTOR,
      p_walkthrough_id: WALKTHROUGH,
      p_floor_id: FLOOR,
      p_asset_id: ASSET,
      p_page_index: 0,
      p_mutation_id: MUTATION,
      p_edits: [
        {
          sourceId: "ink-1",
          expectedRevision: 0,
          leftPct: 0.1,
          topPct: 0.1,
          widthPct: 0.2,
          heightPct: 0.2,
          rotationDeg: 0,
          hidden: false,
        },
      ],
    });
  });

  it("returns current scoped rows on a CAS conflict", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        {
          status: "conflict",
          asset_id: ASSET,
          source_asset_id: ASSET,
          source_id: "ink-1",
          left_pct: 0.3,
          top_pct: 0.2,
          width_pct: 0.2,
          height_pct: 0.2,
          rotation_deg: 10,
          hidden: false,
          revision: 4,
          updated_at: "2026-07-14T12:05:00.000Z",
        },
      ],
      error: null,
    });

    await expect(
      commitImportedPdfAnnotationEditsAction(input),
    ).resolves.toEqual({
      ok: false,
      conflict: true,
      reason: "Annotations changed. Reloaded the latest edits.",
      currentEdits: [
        expect.objectContaining({ sourceId: "ink-1", revision: 4 }),
      ],
    });
  });

  it("rejects duplicate provider rows instead of accepting an incomplete batch", async () => {
    const row = {
      status: "committed",
      asset_id: ASSET,
      source_asset_id: ASSET,
      source_id: "ink-1",
      left_pct: 0.1,
      top_pct: 0.1,
      width_pct: 0.2,
      height_pct: 0.2,
      rotation_deg: 0,
      hidden: false,
      revision: 1,
      updated_at: "2026-07-14T12:00:00.000Z",
    };
    rpc.mockResolvedValueOnce({ data: [row, row], error: null });

    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: [edit, { ...edit, sourceId: "ink-2" }],
      }),
    ).resolves.toEqual({
      ok: false,
      reason: "Could not save imported PDF edits.",
    });
  });

  it("fails closed for removed access and provider errors", async () => {
    mocks.authorizeWalkthroughAction.mockResolvedValueOnce(null);
    await expect(
      commitImportedPdfAnnotationEditsAction(input),
    ).resolves.toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(rpc).not.toHaveBeenCalled();

    mocks.authorizeWalkthroughAction.mockResolvedValueOnce({
      walkthroughId: WALKTHROUGH,
      actorId: ACTOR,
      canWrite: true,
    });
    rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "XX000", message: "raw provider host and schema details" },
    });
    const result = await commitImportedPdfAnnotationEditsAction(input);
    expect(result).toEqual({
      ok: false,
      reason: "Could not save imported PDF edits.",
    });
    expect(JSON.stringify(result)).not.toContain("provider");
  });
});
