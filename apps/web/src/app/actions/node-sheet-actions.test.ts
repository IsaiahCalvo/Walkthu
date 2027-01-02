// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { readNodeSheet, writeNodeSheet } from "@/lib/node-sheet-workbook";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { createClient } from "@/utils/supabase/server";
import { linkNodeSheetAction, myNodeSheetLinksAction, nodeSheetChangedAction, syncNodeSheetAction } from "./node-sheet-actions";

vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));
vi.mock("@/lib/walkthroughs", () => ({ getWalkthroughDetails: vi.fn() }));

const walkthroughId = "00000000-0000-4000-8000-000000000001";
const toBuffer = (bytes: Uint8Array) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

let linkRow: Record<string, unknown> | null;
let readError: { message: string } | null;
let workbook: Uint8Array;
let eTag: string;
let invoke: ReturnType<typeof vi.fn>;
let saved: { id: unknown; walk: unknown; patch: Record<string, unknown> }[];

function details(nodes: { id: string; title: string }[]) {
  return {
    name: "Collier",
    floors: [{ id: "f", name: "Level 1", level_index: 0, active_asset_id: null, floor_assets: [] }],
    nodeTypes: [],
    nodes: nodes.map((n) => ({ ...n, floor_id: "f", pageIndex: 0, xPct: 0, yPct: 0, updated_at: "" })),
    nodeNotes: {},
  };
}

function linkTable() {
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) builder[name] = () => builder;
  builder.maybeSingle = async () => (readError ? { data: null, error: readError } : { data: linkRow, error: null });
  builder.insert = async (row: Record<string, unknown>) => {
    linkRow = row;
    return { error: null };
  };
  builder.update = (patch: Record<string, unknown>) => {
    linkRow = { ...linkRow, ...patch };
    return { eq: async () => ({ error: null }) };
  };
  return builder;
}

function nodeTable() {
  return {
    update: (patch: Record<string, unknown>) => {
      const at: Record<string, unknown> = {};
      const builder: Record<string, unknown> = {};
      builder.eq = (column: string, value: unknown) => {
        at[column] = value;
        return builder;
      };
      for (const name of ["is", "select"]) builder[name] = () => builder;
      builder.maybeSingle = async () => {
        saved.push({ id: at.id, walk: at.walkthrough_id, patch });
        return { data: { id: at.id }, error: null };
      };
      return builder;
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  saved = [];
  linkRow = null;
  readError = null;
  eTag = '"v1"';
  vi.mocked(requireUser).mockResolvedValue({ id: "user-1" } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
  invoke = vi.fn(async (_name: string, { body }: { body: Record<string, unknown> }) => {
    if (body.action === "driveCreate") return { data: { uploadUrl: "https://up.test/new" }, error: null };
    if (body.action === "driveOpen") return { data: { downloadUrl: "https://dl.test/x", eTag }, error: null };
    if (body.action === "driveReplace") {
      if (body.eTag !== eTag) return { data: null, error: { context: { json: async () => ({ error: "changed", code: "conflict" }) } } };
      return { data: { uploadUrl: "https://up.test/replace" }, error: null };
    }
    return { data: null, error: { context: { json: async () => ({ error: "?" }) } } };
  });
  vi.mocked(createClient).mockResolvedValue({ from: (table: string) => (table === "nodes" ? nodeTable() : linkTable()), functions: { invoke } } as never);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: Uint8Array }) => {
      if (url.startsWith("https://up.test/")) {
        workbook = init!.body as Uint8Array;
        eTag = `"v${Number(eTag.slice(2, -1)) + 1}"`;
        return new Response(JSON.stringify({ id: "XL1", name: "Collier - nodes.xlsx", webUrl: "https://contoso/x", eTag, parentReference: { driveId: "b!d" } }));
      }
      return new Response(toBuffer(workbook));
    }),
  );
});

afterEach(() => vi.unstubAllGlobals());

describe("node sheet actions", () => {
  it("links a new workbook, then brings an Excel change in and writes Walkthru's back", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }, { id: "n2", title: "Camera 2" }]) as never);
    const linked = await linkNodeSheetAction(walkthroughId);
    expect(linked).toMatchObject({ ok: true, link: { name: "Collier - nodes.xlsx" } });
    expect(invoke).toHaveBeenCalledWith("sheet-sync", { body: { action: "driveCreate", folder: "Walkthru", title: "Collier - nodes.xlsx" } });
    expect(linkRow).toMatchObject({ drive_id: "b!d", item_id: "XL1", e_tag: '"v2"' });

    // Someone renames Camera 1 in Excel and adds a row of their own.
    const table = (await readNodeSheet(toBuffer(workbook)))!;
    const lines = table.slice(1).map((row) => row.map(String));
    lines[0][1] = "C-1-01";
    lines.push(["", "Spare camera"]);
    workbook = await writeNodeSheet(lines, { bytes: toBuffer(workbook), from: lines.map((_, index) => index + 2) });
    // Meanwhile Camera 2 is renamed in Walkthru.
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }, { id: "n2", title: "Lobby camera" }]) as never);

    const synced = await syncNodeSheetAction(walkthroughId);
    expect(synced).toMatchObject({ ok: true, broughtIn: 1, clashes: [], refused: [], keptRows: 1 });
    expect(saved).toEqual([{ id: "n1", walk: walkthroughId, patch: { title: "C-1-01" } }]);
    expect(invoke).toHaveBeenCalledWith("sheet-sync", { body: { action: "driveReplace", driveId: "b!d", itemId: "XL1", eTag: '"v2"' } });
    const after = (await readNodeSheet(toBuffer(workbook)))!;
    expect(after.slice(1).map((row) => row[1])).toEqual(["C-1-01", "Lobby camera", "Spare camera"]);
    expect((linkRow!.baseline as Record<string, { title: string }>).n2.title).toBe("Lobby camera");
  });

  it("a change Walkthru refuses goes back to Walkthru's value and is reported", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }]) as never);
    await linkNodeSheetAction(walkthroughId);
    const lines = (await readNodeSheet(toBuffer(workbook)))!.slice(1).map((row) => row.map(String));
    lines[0][1] = "x".repeat(300);
    workbook = await writeNodeSheet(lines, { bytes: toBuffer(workbook), from: lines.map((_, index) => index + 2) });

    const synced = await syncNodeSheetAction(walkthroughId);
    expect(synced).toMatchObject({ ok: true, broughtIn: 0, refused: [{ node: "Camera 1", field: "Node", reason: "Title too long (max 200)." }] });
    expect((await readNodeSheet(toBuffer(workbook)))![1][1]).toBe("Camera 1");
  });

  it("brings many Excel changes in over several syncs, and writes the workbook only on the last", async () => {
    const titles = Array.from({ length: 40 }, (_, index) => ({ id: `n${index}`, title: `Camera ${index}` }));
    vi.mocked(getWalkthroughDetails).mockImplementation(async () =>
      details(titles.map((node) => ({ ...node, title: String(saved.find(({ id }) => id === node.id)?.patch.title ?? node.title) }))) as never);
    await linkNodeSheetAction(walkthroughId);
    const lines = (await readNodeSheet(toBuffer(workbook)))!.slice(1).map((row) => row.map(String));
    for (const line of lines) line[1] = `New ${line[1]}`;
    workbook = await writeNodeSheet(lines, { bytes: toBuffer(workbook), from: lines.map((_, index) => index + 2) });
    invoke.mockClear();

    const left: unknown[] = [];
    const written = () => invoke.mock.calls.filter(([, { body }]) => body.action === "driveReplace").length;
    for (let pass = 0; pass < 3; pass += 1) {
      const result = await syncNodeSheetAction(walkthroughId);
      left.push(result.ok && [result.broughtIn, result.more, written()]);
    }
    expect(left).toEqual([[18, 22, 0], [18, 4, 0], [4, undefined, 1]]);
    expect(new Set(saved.map(({ id }) => id)).size).toBe(40);
    expect((linkRow!.baseline as Record<string, { title: string }>).n39.title).toBe("New Camera 39");
  });

  it("a save in OneDrive during the sync is a conflict, said in Walkthru's words", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }]) as never);
    await linkNodeSheetAction(walkthroughId);
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Lobby camera" }]) as never);
    invoke.mockImplementationOnce(async () => ({ data: { downloadUrl: "https://dl.test/x", eTag: '"old"' }, error: null }));
    const synced = await syncNodeSheetAction(walkthroughId);
    expect(synced).toEqual({ ok: false, reason: "Someone saved the workbook while Walkthru was syncing. Sync again.", code: "conflict" });
  });

  it("asks to connect Microsoft when there is no sign-in", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([]) as never);
    invoke.mockImplementationOnce(async () => ({
      data: null,
      error: { context: { json: async () => ({ error: "Connect Microsoft first.", code: "not_connected" }) } },
    }));
    expect(await linkNodeSheetAction(walkthroughId)).toEqual({ ok: false, reason: "Connect Microsoft first.", code: "not_connected" });
  });

  it("a sync with nothing new writes nothing, and keeps the file's tag", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }]) as never);
    await linkNodeSheetAction(walkthroughId);
    invoke.mockClear();
    const synced = await syncNodeSheetAction(walkthroughId);
    expect(synced).toMatchObject({ ok: true, broughtIn: 0, clashes: [], refused: [], keptRows: 0 });
    expect(invoke.mock.calls.map(([, { body }]) => body.action)).toEqual(["driveOpen"]);
    expect(linkRow).toMatchObject({ e_tag: '"v2"' });
  });

  it("the timer's check says whether the workbook changed, without downloading it", async () => {
    vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 1" }]) as never);
    expect(await nodeSheetChangedAction(walkthroughId)).toMatchObject({ ok: false, code: "unlinked" });
    await linkNodeSheetAction(walkthroughId);
    vi.mocked(fetch).mockClear();
    expect(await nodeSheetChangedAction(walkthroughId)).toEqual({ ok: true, changed: false });
    eTag = '"v7"';
    expect(await nodeSheetChangedAction(walkthroughId)).toEqual({ ok: true, changed: true });
    expect(fetch).not.toHaveBeenCalled();
    expect(getWalkthroughDetails).toHaveBeenCalledTimes(1);
  });
});

it.each([[412, "conflict"], [423, "locked"]])("keeps the previous workbook tag after a %s upload response", async (status, code) => {
  vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera" }]) as never);
  await linkNodeSheetAction(walkthroughId, { name: "Nodes.xlsx", folder: "@b!drive:root" });
  expect(invoke).toHaveBeenCalledWith("sheet-sync", { body: { action: "driveCreate", folder: "@b!drive:root", title: "Nodes.xlsx" } });
  vi.mocked(getWalkthroughDetails).mockResolvedValue(details([{ id: "n1", title: "Camera 2" }]) as never);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(toBuffer(workbook)));
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status }));
  expect(await syncNodeSheetAction(walkthroughId)).toMatchObject({ ok: false, code });
  expect(linkRow?.e_tag).toBe('"v2"');
});

it("does not expose a non-HTTPS link returned by the workbook upload", async () => {
  vi.mocked(getWalkthroughDetails).mockResolvedValue(details([]) as never);
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({
    id: "XL1", name: "Nodes.xlsx", webUrl: "javascript:alert(1)", parentReference: { driveId: "d" },
  }));
  expect(await linkNodeSheetAction(walkthroughId)).toMatchObject({ ok: true, link: { webUrl: null } });
});

// KAL-1054: "unlinked" stops the timed sync for good (use-node-sheet-sync.ts),
// so a database that did not answer must not say it.
it("a link that could not be read carries no code, so the timed sync tries again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  readError = { message: "timeout" };
  const unread = { ok: false, reason: "Couldn’t check the Excel workbook. Try again." };
  expect(await nodeSheetChangedAction(walkthroughId)).toEqual(unread);
  expect(await syncNodeSheetAction(walkthroughId)).toEqual(unread);
  expect(await linkNodeSheetAction(walkthroughId)).toEqual(unread);
  expect(invoke).not.toHaveBeenCalled();
  readError = null;
  expect(await nodeSheetChangedAction(walkthroughId)).toMatchObject({ code: "unlinked" });
});

// Settings, Connected services (KAL-1088).
it("lists the workbooks this person started, in documents that are still there", async () => {
  const asked: unknown[][] = [];
  let answer: unknown = { data: [{ walkthrough_id: "w1", name: "Nodes.xlsx", web_url: "https://x.test/1", last_synced_at: null, walkthroughs: { name: "Collier" } }], error: null };
  const table: Record<string, unknown> = {};
  for (const name of ["select", "eq", "is"]) table[name] = (...args: unknown[]) => { asked.push([name, ...args]); return table; };
  table.order = async () => answer;
  vi.mocked(createClient).mockResolvedValue({ from: () => table } as never);
  expect(await myNodeSheetLinksAction()).toMatchObject({ ok: true, links: [{ walkthroughId: "w1", walkName: "Collier" }] });
  expect(asked).toContainEqual(["eq", "linked_by", "user-1"]);
  expect(asked).toContainEqual(["is", "walkthroughs.deleted_at", null]);
  answer = { data: null, error: { message: "no" } };
  expect(await myNodeSheetLinksAction()).toEqual({ ok: false, reason: "The server could not read them." });
});
