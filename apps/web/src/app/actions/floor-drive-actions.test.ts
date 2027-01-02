import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireUser } from "@/lib/auth";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { createClient } from "@/utils/supabase/server";
import {
  floorSavedBackAction,
  linkFloorDriveAction,
  myFloorDriveLinksAction,
  openFloorSaveBackAction,
} from "./floor-drive-actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: vi.fn() }));
vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));

const userId = "00000000-0000-4000-8000-0000000000aa";
const walkthroughId = "00000000-0000-4000-8000-000000000001";
const floorId = "00000000-0000-4000-8000-000000000002";

const row = {
  floor_id: floorId,
  walkthrough_id: walkthroughId,
  drive_id: "d1",
  item_id: "i1",
  name: "Level 2 plan.pdf",
  web_url: "https://od.example/plan",
  e_tag: "etag-1",
  c_tag: "ctag-1",
  last_saved_at: null,
};

let link: typeof row | null;
let readError: { message: string } | null;
const writes: { op: string; value: unknown }[] = [];
const invoke = vi.fn();

function table() {
  const builder: Record<string, unknown> = {};
  for (const name of ["select", "eq"]) builder[name] = () => builder;
  builder.maybeSingle = async () => (readError ? { data: null, error: readError } : { data: link, error: null });
  builder.upsert = async (value: unknown) => {
    writes.push({ op: "upsert", value });
    return { error: null };
  };
  builder.update = (value: unknown) => {
    writes.push({ op: "update", value });
    return { eq: async () => ({ error: null }) };
  };
  return builder;
}

/** Answers sheet-sync calls in order: each entry is the data, or an error code. */
function drive(...answers: ({ code: string } | Record<string, unknown>)[]) {
  for (const answer of answers) {
    invoke.mockImplementationOnce(async () =>
      "code" in answer
        ? { data: null, error: { context: new Response(JSON.stringify({ error: "Changed.", code: answer.code }), { status: 409 }) } }
        : { data: answer, error: null },
    );
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  invoke.mockReset();
  writes.length = 0;
  link = { ...row };
  readError = null;
  vi.mocked(requireUser).mockResolvedValue({ id: userId } as never);
  vi.mocked(authorizeWalkthroughAction).mockResolvedValue({ walkthroughId } as never);
  vi.mocked(createClient).mockResolvedValue({ from: () => table(), functions: { invoke } } as never);
});

describe("linkFloorDriveAction", () => {
  it("keeps the OneDrive file a floor's plan came from", async () => {
    const result = await linkFloorDriveAction(walkthroughId, floorId, {
      driveId: "d1",
      itemId: "i1",
      name: "Level 2 plan.pdf",
      eTag: "etag-1",
      cTag: "ctag-1",
      webUrl: null,
    });
    expect(result).toEqual({ ok: true });
    expect(writes[0]).toMatchObject({
      op: "upsert",
      value: { floor_id: floorId, walkthrough_id: walkthroughId, drive_id: "d1", item_id: "i1", e_tag: "etag-1", c_tag: "ctag-1", linked_by: userId },
    });
  });

  it("refuses someone who can't edit the walkthrough", async () => {
    vi.mocked(authorizeWalkthroughAction).mockResolvedValue(null as never);
    const result = await linkFloorDriveAction(walkthroughId, floorId, { driveId: "d1", itemId: "i1", name: "x.pdf", eTag: null, cTag: null, webUrl: null });
    expect(result).toMatchObject({ ok: false });
    expect(writes).toHaveLength(0);
  });
});

describe("openFloorSaveBackAction", () => {
  it("opens an upload over the PDF with the version Walkthru last saw", async () => {
    drive({ uploadUrl: "https://up.example/1" });
    const result = await openFloorSaveBackAction(walkthroughId, floorId);
    expect(result).toEqual({ ok: true, uploadUrl: "https://up.example/1" });
    expect(invoke.mock.calls[0]![1].body).toEqual({ action: "driveReplace", kind: "pdf", driveId: "d1", itemId: "i1", eTag: "etag-1" });
  });

  it("asks first when the file's content changed in OneDrive", async () => {
    drive({ code: "conflict" }, { eTag: "etag-2", cTag: "ctag-2", name: "Level 2 plan.pdf" });
    const result = await openFloorSaveBackAction(walkthroughId, floorId);
    expect(result).toEqual({
      ok: false,
      code: "conflict",
      reason: "Someone changed Level 2 plan.pdf in OneDrive since Walkthru last saved it.",
    });
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("goes ahead after a rename or move, which keeps the content", async () => {
    drive({ code: "conflict" }, { eTag: "etag-2", cTag: "ctag-1", name: "Level 2 plan (moved).pdf" }, { uploadUrl: "https://up.example/2" });
    const result = await openFloorSaveBackAction(walkthroughId, floorId);
    expect(result).toEqual({ ok: true, uploadUrl: "https://up.example/2" });
    expect(invoke.mock.calls[2]![1].body).toMatchObject({ eTag: "etag-2" });
    expect(writes[0]).toMatchObject({ op: "update", value: { e_tag: "etag-2", name: "Level 2 plan (moved).pdf" } });
  });

  it("saves over the file without a version when the person chose to", async () => {
    drive({ uploadUrl: "https://up.example/3" });
    await openFloorSaveBackAction(walkthroughId, floorId, { force: true });
    expect(invoke.mock.calls[0]![1].body).not.toHaveProperty("eTag");
  });

  it("says when the file was moved or deleted", async () => {
    drive({ code: "gone" });
    const result = await openFloorSaveBackAction(walkthroughId, floorId);
    expect(result).toEqual({ ok: false, code: "gone", reason: "Level 2 plan.pdf was moved or deleted in OneDrive." });
  });
});

describe("floorSavedBackAction", () => {
  it("keeps the version Microsoft answered, and when", async () => {
    const result = await floorSavedBackAction(walkthroughId, floorId, { eTag: "etag-9", cTag: "ctag-9", name: "Level 2 plan.pdf" });
    expect(result).toMatchObject({ ok: true, link: { floorId, name: "Level 2 plan.pdf" } });
    expect(writes[0]).toMatchObject({ op: "update", value: { e_tag: "etag-9", c_tag: "ctag-9", last_saved_by: userId } });
  });
});

// KAL-1054: the database not answering is not "no file".
it("a link that could not be read says so, never that there is no OneDrive file", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  readError = { message: "timeout" };
  for (const answer of [await openFloorSaveBackAction(walkthroughId, floorId), await floorSavedBackAction(walkthroughId, floorId, {})]) {
    expect(answer).toEqual({ ok: false, reason: "Couldn’t check this floor’s OneDrive file. Try again." });
  }
  readError = null;
  link = null;
  expect(await openFloorSaveBackAction(walkthroughId, floorId)).toEqual({ ok: false, reason: "This floor has no OneDrive file to save back to." });
});

// KAL-1088: Settings > Sync lists what you linked, in walks that are still there.
describe("myFloorDriveLinksAction", () => {
  function answer(result: { data: unknown; error: unknown }) {
    const filters: unknown[][] = [];
    const query: Record<string, unknown> = { select: () => query, order: async () => result };
    for (const name of ["eq", "is"]) query[name] = (...args: unknown[]) => { filters.push([name, ...args]); return query; };
    vi.mocked(createClient).mockResolvedValue({ from: () => query } as never);
    return filters;
  }

  it("names each file and its walk, only this person's own", async () => {
    const filters = answer({ data: [{ ...row, sync_minutes: 15, sync_off: false, walkthroughs: { name: "Lobby walk" } }], error: null });
    expect(await myFloorDriveLinksAction()).toEqual({
      ok: true,
      links: [{
        floorId, walkthroughId, walkName: "Lobby walk", name: "Level 2 plan.pdf", webUrl: "https://od.example/plan",
        lastSavedAt: null, syncMinutes: 15, syncOff: false,
      }],
    });
    expect(filters).toEqual([["eq", "linked_by", userId], ["is", "walkthroughs.deleted_at", null]]);
  });

  it("says so when they can't be read, and never calls that none", async () => {
    answer({ data: null, error: { message: "no" } });
    expect(await myFloorDriveLinksAction()).toMatchObject({ ok: false });
  });
});
