import { beforeEach, describe, expect, it, vi } from "vitest";
import { authorizeWalkthroughAction } from "@/lib/walkthrough-action-access";
import { validateUploadedWalkthroughObjectRange } from "@/lib/uploaded-object-validation";
import {
  assertNotesMediaAccess, findNotesMediaAsset, notesMediaIdFromRef,
  type NotesMediaAsset, type NotesMediaReference, type NotesMediaSupabase,
} from "./notes-media-access";

vi.mock("@/lib/walkthrough-action-access", () => ({ authorizeWalkthroughAction: vi.fn() }));
vi.mock("@/lib/uploaded-object-validation", () => ({ validateUploadedWalkthroughObjectRange: vi.fn() }));

const WALK = "11111111-1111-4111-8111-111111111111";
const NODE = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const MEDIA = "44444444-4444-4444-8444-444444444444";
const FOREIGN = "55555555-5555-4555-8555-555555555555";
const ref = `walkthru-media:${MEDIA}`;
const access = vi.mocked(authorizeWalkthroughAction);
const validate = vi.mocked(validateUploadedWalkthroughObjectRange);

function asset(patch: Partial<NotesMediaAsset> = {}): NotesMediaAsset {
  return { id: MEDIA, owner_id: USER, walkthrough_id: WALK, node_id: null, kind: "photo", deleted_at: null,
    storage_path: `${USER}/walkthroughs/${WALK}/global-media/${MEDIA}.png`, ...patch };
}

function client(rows: NotesMediaAsset[], node = { id: NODE, walkthrough_id: WALK, deleted_at: null as string | null }) {
  const calls: Array<[string, string, unknown]> = [];
  const from = vi.fn((table: string) => {
    const response = () => ({ data: table === "nodes" ? node : rows, error: null });
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn((column: string, value: unknown) => { calls.push([table, column, value]); return query; }),
      is: vi.fn((column: string, value: unknown) => { calls.push([table, column, value]); return query; }),
      in: vi.fn((column: string, value: unknown) => { calls.push([table, column, value]); return query; }),
      single: vi.fn(async () => ({ data: table === "nodes" ? node : rows[0], error: null })),
      then: (resolve: (value: ReturnType<typeof response>) => unknown) => Promise.resolve(response()).then(resolve),
    };
    return query;
  });
  return { supabase: { from } as unknown as NotesMediaSupabase, from, calls };
}

function verify(supabase: NotesMediaSupabase, references: readonly NotesMediaReference[] = [{ ref, kind: "photo" }], nodeId: string | null = null) {
  return assertNotesMediaAccess({ supabase, userId: USER, scope: { walkthroughId: WALK, nodeId }, references });
}

describe("scoped Notes media access", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    access.mockResolvedValue({ walkthroughId: WALK, actorId: USER, canWrite: true, canRead: true } as never);
    validate.mockResolvedValue({ ok: true, sizeBytes: 64, mimeType: "image/png" });
  });

  it("authorizes write, binds global scope, deduplicates refs, and range-validates the uploaded object", async () => {
    const db = client([asset()]);
    expect(await verify(db.supabase, [{ ref, kind: "photo", retainedOnly: true }, { ref, kind: "photo" }, { ref, kind: "photo" }])).toEqual({ ok: true });
    expect(access).toHaveBeenCalledWith({ supabase: db.supabase, userId: USER, walkthroughId: WALK, permission: "write" });
    expect(db.calls).toContainEqual(["media_assets", "walkthrough_id", WALK]);
    expect(db.calls).toContainEqual(["media_assets", "node_id", null]);
    expect(db.calls).toContainEqual(["media_assets", "id", [MEDIA]]);
    expect(validate).toHaveBeenCalledTimes(1);
    expect(validate).toHaveBeenCalledWith(expect.objectContaining({ supabase: db.supabase,
      storagePath: asset().storage_path, maxBytes: 100 * 1024 * 1024,
      allowedMimeTypes: new Set(["image/avif", "image/gif", "image/heic", "image/heif", "image/jpeg", "image/png", "image/webp"]),
    }));
  });

  it("does no media work for text-only Notes", async () => {
    const db = client([]);
    expect(await verify(db.supabase, [])).toEqual({ ok: true });
    expect(access).not.toHaveBeenCalled();
    expect(db.from).not.toHaveBeenCalled();
  });

  it.each(["", "https://example.com/photo.png", "/storage/a.png", `walkthru-media:${MEDIA}/photo.png`, "walkthru-media:invalid"])("rejects malformed/external refs before data access: %s", async (value) => {
    const db = client([asset()]);
    expect(await verify(db.supabase, [{ ref: value, kind: "photo" }])).toMatchObject({ ok: false });
    expect(db.from).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
    expect(notesMediaIdFromRef(value)).toBeNull();
  });

  it("denies readonly collaborators before reading media", async () => {
    const db = client([asset()]);
    access.mockResolvedValue(null);
    expect(await verify(db.supabase)).toMatchObject({ ok: false });
    expect(db.from).not.toHaveBeenCalled();
    expect(validate).not.toHaveBeenCalled();
  });

  it.each([
    { walkthrough_id: FOREIGN }, { node_id: NODE }, { kind: "video" as const },
    { deleted_at: "2026-10-13T00:00:00Z" }, { owner_id: FOREIGN },
    { storage_path: `${USER}/walkthroughs/${FOREIGN}/global-media/${MEDIA}.png` },
    { storage_path: `${USER}/walkthroughs/${WALK}/global-media/${MEDIA}.svg` },
  ])("denies foreign scope, mismatched kind, deleted or arbitrary-path assets: %j", async (patch) => {
    const db = client([asset(patch)]);
    expect(await verify(db.supabase)).toMatchObject({ ok: false });
    expect(validate).not.toHaveBeenCalled();
  });

  it("allows a deleted retained-only reference in the same scope without requiring its removed object", async () => {
    const db = client([asset({ deleted_at: "2026-10-13T00:00:00Z" })]);
    expect(await verify(db.supabase, [{ ref, kind: "photo", retainedOnly: true }])).toEqual({ ok: true });
    expect(validate).not.toHaveBeenCalled();
    expect(await verify(db.supabase, [{ ref, kind: "photo", retainedOnly: true }, { ref, kind: "photo" }])).toMatchObject({ ok: false });
  });

  it("does not accept foreign refs hidden in retained history", async () => {
    const db = client([asset({ walkthrough_id: FOREIGN, deleted_at: "2026-10-13T00:00:00Z" })]);
    expect(await verify(db.supabase, [{ ref, kind: "photo", retainedOnly: true }])).toMatchObject({ ok: false });
  });

  it.each([{ walkthrough_id: FOREIGN }, { deleted_at: "2026-10-13T00:00:00Z" }])("requires the canonical pin to be live and in the walkthrough", async (patch) => {
    const db = client([asset()], { id: NODE, walkthrough_id: WALK, deleted_at: null, ...patch });
    expect(await verify(db.supabase, undefined, NODE)).toMatchObject({ ok: false });
    expect(db.from).toHaveBeenCalledTimes(1);
    expect(validate).not.toHaveBeenCalled();
  });

  it("requires actual uploaded object size, MIME and bytes to pass, so a pre-inserted row is insufficient", async () => {
    const db = client([asset()]);
    validate.mockResolvedValue({ ok: false, code: "object_missing", reason: "Uploaded audio was not found.", quarantine: false });
    expect(await verify(db.supabase)).toMatchObject({ ok: false });
  });

  it("bounds live object validation concurrency to four", async () => {
    const assets = Array.from({ length: 9 }, (_, index) => {
      const id = `44444444-4444-4444-8444-${String(index).padStart(12, "0")}`;
      return asset({ id, storage_path: `${USER}/walkthroughs/${WALK}/global-media/${id}.png` });
    });
    const db = client(assets);
    let active = 0, peak = 0;
    validate.mockImplementation(async () => {
      peak = Math.max(peak, ++active);
      await new Promise(resolve => setTimeout(resolve, 0));
      active--;
      return { ok: true, sizeBytes: 64, mimeType: "image/png" };
    });
    expect(await verify(db.supabase, assets.map(row => ({ ref: `walkthru-media:${row.id}`, kind: "photo" })))).toEqual({ ok: true });
    expect(peak).toBe(4);
    expect(validate).toHaveBeenCalledTimes(9);
  });

  it("caps distinct assets at 100 before querying but tolerates repeated IDs", async () => {
    const db = client([asset()]);
    const references = Array.from({ length: 101 }, (_, index) => ({ ref: `walkthru-media:44444444-4444-4444-8444-${String(index).padStart(12, "0")}`, kind: "photo" as const }));
    expect(await verify(db.supabase, references)).toMatchObject({ ok: false });
    expect(db.from).not.toHaveBeenCalled();
    expect(await verify(db.supabase, Array.from({ length: 101 }, () => ({ ref, kind: "photo" })))).toEqual({ ok: true });
  });

  it("binds secure read resolution to a pin and its kind", async () => {
    const row = asset({ node_id: NODE, kind: "audio", storage_path: `${USER}/walkthroughs/${WALK}/nodes/${NODE}/audio/${MEDIA}.webm` });
    const db = client([row]);
    expect(await findNotesMediaAsset({ supabase: db.supabase, userId: USER, scope: { walkthroughId: WALK, nodeId: NODE }, mediaAssetId: MEDIA, kind: "audio", permission: "read" })).toEqual({ ok: true, asset: row });
    expect(db.calls).toContainEqual(["nodes", "walkthrough_id", WALK]);
    expect(db.calls).toContainEqual(["nodes", "deleted_at", null]);
    expect(db.calls).toContainEqual(["media_assets", "node_id", NODE]);
  });
});
