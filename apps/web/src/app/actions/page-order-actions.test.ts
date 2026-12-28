import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import { copyPageAction } from "./page-order-actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const userId = "00000000-0000-4000-8000-0000000000aa";
const walkthroughId = "00000000-0000-4000-8000-000000000001";
const floorId = "00000000-0000-4000-8000-000000000002";
const assetId = "00000000-0000-4000-8000-000000000003";
const nodeId = "00000000-0000-4000-8000-000000000004";
const mediaId = "00000000-0000-4000-8000-000000000005";
const photoPath = `${userId}/walkthroughs/${walkthroughId}/nodes/${nodeId}/media/${mediaId}.jpg`;

/** A query that resolves to the rows given for its table, whatever filters it gets. */
function query(rows: unknown[]) {
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "eq", "gt", "in", "is", "not", "order", "limit", "range"]) {
    builder[name] = () => builder;
  }
  builder.then = (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null });
  return builder;
}

const rpc = vi.fn();
const copy = vi.fn();
const remove = vi.fn();
let tables: Record<string, unknown[]>;

const order = [
  { floorId, assetId, pageIndex: 0 },
  { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 0 },
];

beforeEach(() => {
  vi.clearAllMocks();
  tables = {
    nodes: [{ id: nodeId, page_index: 0 }],
    annotations: [],
    imported_pdf_annotation_edits: [],
    media_assets: [{ id: mediaId, node_id: nodeId, storage_path: photoPath }],
    notes: [],
  };
  vi.mocked(requireUser).mockResolvedValue({ id: userId } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
  copy.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
  vi.mocked(createClient).mockResolvedValue({
    from: (table: string) => query(tables[table] ?? []),
    rpc,
    storage: { from: () => ({ copy, remove }) },
  } as never);
});

describe("copyPageAction", () => {
  it("copies each attachment to a new file, then copies the page's rows", async () => {
    rpc.mockImplementation(async (_name, args) => ({
      data: { status: "saved", revision: 4, order: args.p_order },
      error: null,
    }));
    const result = await copyPageAction({
      walkthroughId,
      expectedRevision: 3,
      order,
      copy: { floorId, contentPageIndex: 0, pageIndex: 1000001 },
    });
    expect(result).toEqual({ ok: true, order, revision: 4 });
    expect(copy).toHaveBeenCalledTimes(1);
    const [from, to] = copy.mock.calls[0]!;
    expect(from).toBe(photoPath);
    const [name, args] = rpc.mock.calls[0]!;
    expect(name).toBe("copy_walkthrough_pages");
    const [request] = args.p_copies;
    const newNodeId = request.nodeMap[nodeId];
    const newMedia = request.mediaMap[mediaId];
    expect(to).toBe(`${userId}/walkthroughs/${walkthroughId}/nodes/${newNodeId}/media/${newMedia.id}.jpg`);
    expect(newMedia).toEqual({ id: newMedia.id, path: to, sourcePath: photoPath });
    expect(request.blobMap).toEqual({ [photoPath]: to });
    expect(request).toMatchObject({ floorId, sourcePageIndex: 0, pageIndex: 1000001 });
    expect(remove).not.toHaveBeenCalled();
  });

  it("moves the copy past indices old rows still hold", async () => {
    tables.nodes = [{ id: nodeId, page_index: 1000004 }];
    rpc.mockImplementation(async (_name, args) => ({
      data: { status: "saved", revision: 4, order: args.p_order },
      error: null,
    }));
    const result = await copyPageAction({
      walkthroughId,
      expectedRevision: 3,
      order,
      copy: { floorId, contentPageIndex: 0, pageIndex: 1000001 },
    });
    expect(result.ok && result.order[1]).toMatchObject({ pageIndex: 1000005, sourcePageIndex: 0 });
    expect(rpc.mock.calls[0]![1].p_copies[0].pageIndex).toBe(1000005);
  });

  it("removes the copied files when the database refuses the copy", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "40001", message: "Page content changed." } });
    const result = await copyPageAction({
      walkthroughId,
      expectedRevision: 3,
      order,
      copy: { floorId, contentPageIndex: 0, pageIndex: 1000001 },
    });
    expect(result).toEqual({ ok: false, reason: "The page changed while copying. Reload and try again." });
    expect(remove).toHaveBeenCalledWith([copy.mock.calls[0]![1]]);
  });

  it("copies a blank page of a picked size, nodes and size included", async () => {
    tables.nodes = [{ id: nodeId, page_index: 1000001 }];
    tables.media_assets = [];
    const sized = { blank: true as const, widthPt: 1728, heightPt: 2592 };
    const blankOrder = [
      { floorId, assetId, pageIndex: 0 },
      { floorId, assetId, pageIndex: 1000001, sourcePageIndex: 0, ...sized },
      { floorId, assetId, pageIndex: 1000002, sourcePageIndex: 0, ...sized },
    ];
    rpc.mockImplementation(async (_name, args) => ({
      data: { status: "saved", revision: 4, order: args.p_order },
      error: null,
    }));
    const result = await copyPageAction({
      walkthroughId,
      expectedRevision: 3,
      order: blankOrder,
      copy: { floorId, contentPageIndex: 1000001, pageIndex: 1000002 },
    });
    expect(result.ok && result.order[2]).toMatchObject({ blank: true, widthPt: 1728, heightPt: 2592 });
    expect(rpc.mock.calls[0]![1].p_copies[0]).toMatchObject({ sourcePageIndex: 1000001 });
  });

  it("refuses a copy the order does not show", async () => {
    const result = await copyPageAction({
      walkthroughId,
      expectedRevision: 3,
      order: [order[0]!, { ...order[1]!, hidden: true as const }],
      copy: { floorId, contentPageIndex: 0, pageIndex: 1000001 },
    });
    expect(result).toEqual({ ok: false, reason: "Invalid page copy." });
    expect(rpc).not.toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
  });

  it("assigns a fresh suite_device_id in the copy_walkthrough_pages_internal migration", async () => {
    const { readFileSync } = await import("node:fs");
    const { resolve } = await import("node:path");
    const sql = readFileSync(
      resolve(
        process.cwd(),
        "../../supabase/migrations/20261126170000_copy_page_fresh_suite_device_id.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("create or replace function private.copy_walkthrough_pages_internal");
    expect(sql).toContain(
      "'suite_device_id',case when v_node.suite_device_id is not null or v_node.node_type_id is not null then v_id else null end",
    );
  });
});
