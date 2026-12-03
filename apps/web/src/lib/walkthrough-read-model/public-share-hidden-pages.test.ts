import { describe, expect, it, vi } from "vitest";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
} from "./public-share-assembler";

const WALK = "11111111-1111-4111-8111-111111111111";
const FLOOR = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";

function edit(pageIndex: number, id: string) {
  return {
    walkthrough_id: WALK,
    floor_id: FLOOR,
    asset_id: ASSET,
    source_asset_id: ASSET,
    page_index: pageIndex,
    source_annotation_id: id,
    left_pct: 0.1,
    top_pct: 0.1,
    width_pct: 0.2,
    height_pct: 0.2,
    rotation_deg: 0,
    hidden: false,
    revision: 1,
    updated_at: "2026-12-02T00:00:00.000Z",
  };
}

function bundleRow(): PublicShareBundleRow {
  return {
    link_created_at: "2026-12-02T00:00:00Z",
    link_expires_at: null,
    walkthrough: {
      id: WALK,
      name: "Shared walkthrough",
      address: null,
      status: "review",
      updated_at: "2026-12-02T00:00:00Z",
      owner_id: "owner-1",
      // Page 2 (index 1) was deleted in Pages; Undo could still bring it back.
      page_order: [
        { floorId: FLOOR, assetId: ASSET, pageIndex: 0 },
        { floorId: FLOOR.toUpperCase(), assetId: ASSET, pageIndex: 1, hidden: true },
      ],
    },
    floors: null,
    nodes: [
      { id: "node-visible", floor_id: FLOOR, title: "Door", page_index: 0, x_pct: 0.2, y_pct: 0.2, updated_at: "2026-12-02T00:00:00Z" },
      { id: "node-legacy", floor_id: FLOOR, title: "Old", page_index: null, x_pct: 0.3, y_pct: 0.3, updated_at: "2026-12-02T00:00:00Z" },
      { id: "node-hidden", floor_id: FLOOR, title: "Camera", page_index: 1, x_pct: 0.5, y_pct: 0.5, updated_at: "2026-12-02T00:00:00Z" },
    ],
    media_assets: [
      { id: "photo-visible", kind: "photo", node_id: "node-visible", captured_at_ms: 1, storage_path: "walk/visible.jpg" },
      { id: "photo-hidden", kind: "photo", node_id: "NODE-HIDDEN", captured_at_ms: 2, storage_path: "walk/hidden.jpg" },
      { id: "photo-walk", kind: "photo", node_id: null, captured_at_ms: 3, storage_path: "walk/general.jpg" },
    ],
    notes: [
      { id: "note-visible", node_id: "node-visible", floor_id: FLOOR, walkthrough_id: WALK, input_kind: "text", text: "ok", updated_at: "2026-12-02T00:00:00Z" },
      { id: "note-hidden", node_id: "node-hidden", floor_id: FLOOR, walkthrough_id: WALK, input_kind: "text", text: "secret", updated_at: "2026-12-02T00:00:00Z" },
      { id: "note-walk", node_id: null, floor_id: null, walkthrough_id: WALK, input_kind: "text", text: "general", updated_at: "2026-12-02T00:00:00Z" },
    ],
    audio_recordings: null,
    transcripts: null,
    action_items: null,
    imported_pdf_annotation_edits: [edit(0, "ink-visible"), edit(1, "ink-hidden")],
  };
}

describe("public share leaves out a deleted page (#621)", () => {
  it("drops the page's Nodes, their notes and media, and its imported PDF edits", () => {
    const bundle = rowsFromPublicShareBundle(bundleRow());

    expect(bundle!.rows.nodes!.map((node) => node.id)).toEqual(["node-visible", "node-legacy"]);
    expect(bundle!.rows.mediaAssets!.map((media) => media.id)).toEqual(["photo-visible", "photo-walk"]);
    expect(bundle!.rows.notes!.map((note) => note.id)).toEqual(["note-visible", "note-walk"]);
    expect(
      bundle!.rows.importedPdfAnnotationEdits!.map((row) => row.source_annotation_id),
    ).toEqual(["ink-visible"]);
  });

  it("never signs the deleted page's photo in the assembled share", async () => {
    const signedMediaUrl = vi.fn(async (path: string) => `signed:${path}`);
    const bundle = rowsFromPublicShareBundle(bundleRow());
    const details = await assemblePublicShareDetails({ rows: bundle!.rows, signer: { signedMediaUrl } });

    expect(details.nodes.map((node) => node.id)).toEqual(["node-visible", "node-legacy"]);
    expect(details.notes.map((note) => note.id)).toEqual(["note-visible", "note-walk"]);
    expect(signedMediaUrl).not.toHaveBeenCalledWith("walk/hidden.jpg");
  });

  it("keeps every row when no page is deleted", () => {
    const row = bundleRow();
    row.walkthrough!.page_order = [{ floorId: FLOOR, assetId: ASSET, pageIndex: 1 }];
    const bundle = rowsFromPublicShareBundle(row);

    expect(bundle!.rows.nodes).toHaveLength(3);
    expect(bundle!.rows.mediaAssets).toHaveLength(3);
    expect(bundle!.rows.notes).toHaveLength(3);
    expect(bundle!.rows.importedPdfAnnotationEdits).toHaveLength(2);
  });
});
