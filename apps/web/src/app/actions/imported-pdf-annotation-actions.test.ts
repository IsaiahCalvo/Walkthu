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

import { IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON } from "@/lib/imported-pdf-annotation-edit-contract";
import { commitImportedPdfAnnotationEditsAction } from "./imported-pdf-annotation-actions";

const WALKTHROUGH = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";
const SOURCE_ASSET = "44444444-4444-4444-8444-444444444444";
const ACTOR = "55555555-5555-4555-8555-555555555555";
const MUTATION = "66666666-6666-4666-8666-666666666666";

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
  sourceAssetId: SOURCE_ASSET,
  pageIndex: 0,
  mutationId: MUTATION,
  edits: [edit],
};

let rpc: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  rpc = vi.fn(async () => ({ data: [rpcRow()], error: null }));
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
  it("rejects malformed scope and non-finite geometry before auth", async () => {
    await expect(
      commitImportedPdfAnnotationEditsAction({ ...input, assetId: "bad" }),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit scope." });
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: [{ ...edit, rotationDeg: Number.NaN }],
      }),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit rotation." });
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        extra: true,
      } as typeof input),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit scope." });
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: [edit, edit],
      }),
    ).resolves.toEqual({ ok: false, reason: "Duplicate edit source id." });
    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: Array.from({ length: 65 }, (_, index) => ({
          ...edit,
          sourceId: `ink-${index}`,
        })),
      }),
    ).resolves.toEqual({ ok: false, reason: "Invalid edit batch." });
    expect(mocks.requireUser).not.toHaveBeenCalled();
  });

  it("authorizes canonical write access and sends one flattened bounded batch", async () => {
    await expect(commitImportedPdfAnnotationEditsAction(input)).resolves.toEqual({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: "ink-1",
          box: edit.box,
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
      p_source_asset_id: SOURCE_ASSET,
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

  it("writes validated styles through the selected-edit RPC and checks its returned style", async () => {
    const scope = { floorId: FLOOR, assetId: ASSET, sourceAssetId: SOURCE_ASSET, pageIndex: 0 };
    const style = { color: "#fa3500", fillColor: "none", lineStyle: "dashed" as const, widthPx: 3 };
    const styled = { ...input, edits: [{ ...edit, style }] };
    const returned = (value: typeof style) => ({
      data: { native: null, imported: [{ scope, rows: [rpcRow({ style: value })] }] },
      error: null,
    });
    rpc.mockResolvedValueOnce(returned({ widthPx: 3, lineStyle: "dashed", fillColor: "none", color: "#fa3500" }));
    await expect(commitImportedPdfAnnotationEditsAction(styled)).resolves.toMatchObject({
      ok: true, edits: [{ style, sourceId: edit.sourceId, revision: 1 }],
    });
    expect(rpc).toHaveBeenCalledWith("commit_selected_annotation_edits", {
      p_walkthrough_id: WALKTHROUGH, p_mutation_id: MUTATION, p_native_operations: [],
      p_imported_groups: [{ ...scope, edits: [{ ...edit.box, sourceId: edit.sourceId,
        expectedRevision: 0, hidden: false, rotationDeg: 0, style, copySourceId: null }] }],
    });
    rpc.mockResolvedValueOnce(returned({ ...style, widthPx: 4 }));
    await expect(commitImportedPdfAnnotationEditsAction(styled)).resolves.toMatchObject({ ok: false });
    mocks.authorizeWalkthroughAction.mockResolvedValueOnce(null);
    await expect(commitImportedPdfAnnotationEditsAction(styled)).resolves.toMatchObject({ ok: false });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("reloads the author's current paint and revision when a style write loses a race", async () => {
    const scope = { ...input, edits: [{ ...edit, style: { color: "#abc" } }] };
    rpc.mockResolvedValueOnce({ data: null, error: { code: "40001" } });
    const rows = [rpcRow({ source_annotation_id: edit.sourceId, revision: 2, style: { widthPx: 8 } })];
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockResolvedValue({ data: rows }) };
    mocks.createClient.mockResolvedValueOnce({ rpc, from: vi.fn(() => query) });
    await expect(commitImportedPdfAnnotationEditsAction(scope)).resolves.toMatchObject({
      ok: false, conflict: true, currentEdits: [{ sourceId: edit.sourceId, present: true,
        revision: 2, edit: { style: { widthPx: 8 } } }],
    });
    expect(query.eq).toHaveBeenCalledWith("walkthrough_id", WALKTHROUGH);
    expect(query.eq).toHaveBeenCalledWith("source_asset_id", SOURCE_ASSET);
    expect(query.in).toHaveBeenCalledWith("source_annotation_id", [edit.sourceId]);
  });

  it("persists per-axis landscape and portrait geometry unchanged", async () => {
    const landscapeEdit = {
      ...edit,
      sourceId: "landscape-ink",
      box: {
        leftPct: 10 / 200,
        topPct: 30 / 100,
        widthPct: 20 / 200,
        heightPct: 40 / 100,
      },
      rotationDeg: 90,
    };
    const portraitEdit = {
      ...edit,
      sourceId: "portrait-ink",
      box: {
        leftPct: 30 / 100,
        topPct: 10 / 200,
        widthPct: 40 / 100,
        heightPct: 20 / 200,
      },
      rotationDeg: 90,
    };
    rpc.mockResolvedValueOnce({
      data: [
        rpcRow({
          source_id: landscapeEdit.sourceId,
          left_pct: landscapeEdit.box.leftPct,
          top_pct: landscapeEdit.box.topPct,
          width_pct: landscapeEdit.box.widthPct,
          height_pct: landscapeEdit.box.heightPct,
          rotation_deg: landscapeEdit.rotationDeg,
        }),
        rpcRow({
          source_id: portraitEdit.sourceId,
          left_pct: portraitEdit.box.leftPct,
          top_pct: portraitEdit.box.topPct,
          width_pct: portraitEdit.box.widthPct,
          height_pct: portraitEdit.box.heightPct,
          rotation_deg: portraitEdit.rotationDeg,
        }),
      ],
      error: null,
    });

    await expect(
      commitImportedPdfAnnotationEditsAction({
        ...input,
        edits: [landscapeEdit, portraitEdit],
      }),
    ).resolves.toEqual({
      ok: true,
      idempotent: false,
      edits: [
        {
          sourceId: landscapeEdit.sourceId,
          box: landscapeEdit.box,
          rotationDeg: 90,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
        {
          sourceId: portraitEdit.sourceId,
          box: portraitEdit.box,
          rotationDeg: 90,
          hidden: false,
          revision: 1,
          updatedAt: "2026-07-14T12:00:00.000Z",
        },
      ],
    });
    expect(rpc).toHaveBeenCalledWith(
      "commit_imported_pdf_annotation_edits",
      expect.objectContaining({
        p_edits: [
          expect.objectContaining({
            leftPct: 10 / 200,
            topPct: 30 / 100,
            widthPct: 20 / 200,
            heightPct: 40 / 100,
            rotationDeg: 90,
          }),
          expect.objectContaining({
            leftPct: 30 / 100,
            topPct: 10 / 200,
            widthPct: 40 / 100,
            heightPct: 20 / 200,
            rotationDeg: 90,
          }),
        ],
      }),
    );
  });

  it("accepts a complete conflict including authoritative absence", async () => {
    rpc.mockResolvedValueOnce({
      data: [
        rpcRow({
          status: "conflict",
          present: false,
          left_pct: null,
          top_pct: null,
          width_pct: null,
          height_pct: null,
          rotation_deg: null,
          hidden: null,
          revision: 0,
          updated_at: null,
        }),
      ],
      error: null,
    });
    await expect(commitImportedPdfAnnotationEditsAction(input)).resolves.toEqual({
      ok: false,
      conflict: true,
      reason: "Imported PDF annotations changed. Try again.",
      currentEdits: [{ sourceId: "ink-1", present: false, revision: 0 }],
    });
  });

  it.each([
    {
      name: "duplicate response",
      data: [rpcRow(), rpcRow()],
      edits: [edit, { ...edit, sourceId: "ink-2" }],
    },
    {
      name: "mixed statuses",
      data: [
        rpcRow(),
        rpcRow({ status: "conflict", source_id: "ink-2" }),
      ],
      edits: [edit, { ...edit, sourceId: "ink-2" }],
    },
    {
      name: "wrong source asset",
      data: [rpcRow({ source_asset_id: ASSET })],
      edits: [edit],
    },
    {
      name: "valid but wrong committed geometry",
      data: [rpcRow({ left_pct: 0.2 })],
      edits: [edit],
    },
    {
      name: "valid but wrong committed revision",
      data: [rpcRow({ revision: 2 })],
      edits: [edit],
    },
    {
      name: "malformed conflict absence",
      data: [rpcRow({ status: "conflict", present: false, revision: 0 })],
      edits: [edit],
    },
  ])("fails closed for $name", async ({ data, edits }) => {
    rpc.mockResolvedValueOnce({ data, error: null });
    await expect(
      commitImportedPdfAnnotationEditsAction({ ...input, edits }),
    ).resolves.toEqual({
      ok: false,
      reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON,
    });
  });

  it.each([
    { name: "null row", row: null },
    { name: "undefined row", row: undefined },
    { name: "number row", row: 42 },
    { name: "string row", row: "malformed" },
  ])("fails closed for $name", async ({ row }) => {
    rpc.mockResolvedValueOnce({ data: [row], error: null });
    await expect(commitImportedPdfAnnotationEditsAction(input)).resolves.toEqual({
      ok: false,
      reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON,
    });
  });

  it("does not expose provider details or call the RPC after access removal", async () => {
    mocks.authorizeWalkthroughAction.mockResolvedValueOnce(null);
    await expect(commitImportedPdfAnnotationEditsAction(input)).resolves.toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(rpc).not.toHaveBeenCalled();

    mocks.authorizeWalkthroughAction.mockResolvedValueOnce({ canWrite: true });
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "secret database/provider details" },
    });
    const result = await commitImportedPdfAnnotationEditsAction(input);
    expect(result).toEqual({
      ok: false,
      reason: IMPORTED_PDF_ANNOTATION_EDIT_RETRY_REASON,
    });
    expect(JSON.stringify(result)).not.toContain("database/provider");
  });
});

function rpcRow(overrides: Record<string, unknown> = {}) {
  return {
    status: "committed",
    walkthrough_id: WALKTHROUGH,
    floor_id: FLOOR,
    asset_id: ASSET,
    source_asset_id: SOURCE_ASSET,
    page_index: 0,
    source_id: "ink-1",
    present: true,
    left_pct: 0.1,
    top_pct: 0.1,
    width_pct: 0.2,
    height_pct: 0.2,
    rotation_deg: 0,
    hidden: false,
    revision: 1,
    updated_at: "2026-07-14T12:00:00.000Z",
    ...overrides,
  };
}
