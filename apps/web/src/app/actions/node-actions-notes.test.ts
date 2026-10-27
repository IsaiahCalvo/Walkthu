// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
  NOTES_ENGINE_VERSION,
  NOTES_NATIVE_BOX_TYPE,
  notesBlockSnapshotSummary,
  parseNotesDocument,
  serializeNotesDocument,
} from "@walkthrough/shared";
import { getWalkthroughDetails } from "@/lib/walkthrough-read-model/details";
import { draftKey } from "@/components/viewer/pin-layer/pin-draft-persistence";
import { useGlobalWorkspaceNotes } from "@/components/viewer/pin-layer/use-global-workspace-notes";
import { usePopupNotes } from "@/components/viewer/pin-layer/use-popup-notes";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
  findActiveWalkthroughRecording: vi.fn(),
  assertSafeTipTapContentJsonString: vi.fn(),
  assertNotesMediaAccess: vi.fn(),
}));

vi.mock("node:crypto", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:crypto")>();
  const randomUUID = () => "note-client-id";
  return { ...original, randomUUID, default: { ...original, randomUUID } };
});

vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: mocks.createSupabaseAdminClient,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));

vi.mock("@/lib/walkthrough-action-access", () => ({
  authorizeWalkthroughAction: mocks.authorizeWalkthroughAction,
}));

vi.mock("@/lib/active-recording", () => ({
  findActiveWalkthroughRecording: mocks.findActiveWalkthroughRecording,
}));

vi.mock("@/lib/tiptap-content-security", () => ({
  assertSafeTipTapContentJsonString: mocks.assertSafeTipTapContentJsonString,
}));

vi.mock("@/lib/notes-media-access", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/notes-media-access")>(),
  assertNotesMediaAccess: mocks.assertNotesMediaAccess,
}));

import {
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "./node-actions";

describe("atomic note actions", () => {
  afterEach(async () => {
    await act(async () => { cleanup(); });
    vi.clearAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("maps stylus content and commits node notes through the trusted RPC", async () => {
    const session = createSessionClient();
    const admin = createAdminClient({
      data: [{ note_id: "note-1", updated_at: "2026-07-14T12:00:00Z" }],
      error: null,
    });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue({
      id: "recording-1",
      owner_id: "member-1",
      started_at: "2026-07-14T11:00:00Z",
    });

    const result = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: '{"type":"doc","content":[]}',
      inputKind: "stylus",
    });

    expect(result).toEqual({ ok: true, updatedAt: "2026-07-14T12:00:00Z" });
    expect(admin.rpcCalls).toEqual([
      {
        name: "upsert_walkthrough_note_content",
        args: {
          p_actor_id: "member-1",
          p_walkthrough_id: "walk-1",
          p_node_id: "node-1",
          p_text: '{"type":"doc","content":[]}',
          p_input_kind: "freehand",
          p_created_during_recording_id: "recording-1",
          p_client_id: "note-client-id",
        },
      },
    ]);
    expect(session.tables).toEqual(["nodes"]);
  });

  it("commits walkthrough notes through the same atomic boundary", async () => {
    const session = createSessionClient();
    const admin = createAdminClient({
      data: [{ note_id: "note-2", updated_at: "2026-07-14T12:01:00Z" }],
      error: null,
    });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue(null);

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walk-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result).toEqual({ ok: true, updatedAt: "2026-07-14T12:01:00Z" });
    expect(admin.rpcCalls[0]).toEqual({
      name: "upsert_walkthrough_note_content",
      args: expect.objectContaining({
        p_actor_id: "member-1",
        p_walkthrough_id: "walk-1",
        p_node_id: null,
        p_input_kind: "typed",
        p_created_during_recording_id: null,
      }),
    });
    expect(session.tables).toEqual([]);
  });

  it("does not expose database details when the atomic commit fails", async () => {
    const session = createSessionClient();
    const admin = createAdminClient({
      data: null,
      error: { message: "duplicate key value exposes private schema" },
    });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue(null);

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walk-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result).toEqual({ ok: false, reason: "Could not save notes." });
  });

  it.each((["walkthrough", "node"] as const).flatMap(scope =>
    (["photo", "video", "audio"] as const).map(kind => ({ scope, kind }))))(
    "authorizes native $kind media in $scope Notes before committing the unchanged envelope",
    async ({ scope, kind }) => {
      const session = createSessionClient();
      const admin = createAdminClient({ data: [{ note_id: "media-note", updated_at: "2026-10-13T03:15:00Z" }], error: null });
      arrangeAuthorized(session, admin);
      mocks.findActiveWalkthroughRecording.mockResolvedValue(null);
      const text = nativeNotesContent({ media: [{ kind }], includeDrawing: false });

      const result = scope === "walkthrough"
        ? await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", text })
        : await upsertNodeNotesAction({ nodeId: "node-1", text });

      expect(result).toEqual({ ok: true, updatedAt: "2026-10-13T03:15:00Z" });
      expect(mocks.assertNotesMediaAccess).toHaveBeenCalledExactlyOnceWith({
        supabase: session, userId: "member-1",
        scope: { walkthroughId: "walk-1", nodeId: scope === "walkthrough" ? null : "node-1" },
        references: [{ ref: nativeMediaRef(kind), kind }],
      });
      expect(mocks.authorizeWalkthroughAction).toHaveBeenCalledWith({
        supabase: session, userId: "member-1", walkthroughId: "walk-1", permission: "write",
      });
      expect(mocks.assertNotesMediaAccess.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.authorizeWalkthroughAction.mock.invocationCallOrder[0]);
      expect(admin.rpcCalls).toEqual([{
        name: "upsert_walkthrough_note_content",
        args: {
          p_actor_id: "member-1", p_walkthrough_id: "walk-1", p_node_id: scope === "walkthrough" ? null : "node-1",
          p_text: text, p_input_kind: "typed", p_created_during_recording_id: null, p_client_id: "note-client-id",
        },
      }]);
      expect(admin.rpc.mock.invocationCallOrder[0]).toBeGreaterThan(mocks.assertNotesMediaAccess.mock.invocationCallOrder[0]);
    },
  );

  it.each(["walkthrough", "node"] as const)("withholds the trusted RPC when scoped media access denies %s Notes", async scope => {
    const session = createSessionClient();
    const admin = createAdminClient({ data: [{ note_id: "media-note", updated_at: "2026-10-13T03:15:00Z" }], error: null });
    arrangeAuthorized(session, admin);
    const denial = { ok: false, reason: "Notes media was not found or is unavailable in this note." };
    mocks.assertNotesMediaAccess.mockResolvedValue(denial);
    const text = nativeNotesContent({ media: [{ kind: "photo" }, { kind: "video" }, { kind: "audio" }], includeDrawing: false });

    const result = scope === "walkthrough"
      ? await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", text })
      : await upsertNodeNotesAction({ nodeId: "node-1", text });

    expect(result).toEqual(denial);
    expect(mocks.assertNotesMediaAccess).toHaveBeenCalledExactlyOnceWith({
      supabase: session, userId: "member-1",
      scope: { walkthroughId: "walk-1", nodeId: scope === "walkthrough" ? null : "node-1" },
      references: (["photo", "video", "audio"] as const).map(kind => ({ ref: nativeMediaRef(kind), kind })),
    });
    expect(mocks.findActiveWalkthroughRecording).not.toHaveBeenCalled();
    expect(mocks.createSupabaseAdminClient).not.toHaveBeenCalled();
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it.each(["walkthrough", "node"] as const)("skips media access for native text-only %s Notes", async scope => {
    const session = createSessionClient();
    const admin = createAdminClient({ data: [{ note_id: "text-note", updated_at: "2026-10-13T03:15:00Z" }], error: null });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue(null);
    const text = nativeNotesContent({ includeDrawing: false });

    const result = scope === "walkthrough"
      ? await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", text })
      : await upsertNodeNotesAction({ nodeId: "node-1", text });

    expect(result).toEqual({ ok: true, updatedAt: "2026-10-13T03:15:00Z" });
    expect(mocks.assertNotesMediaAccess).not.toHaveBeenCalled();
    expect(admin.rpcCalls).toHaveLength(1);
    expect(admin.rpcCalls[0].args.p_text).toBe(text);
  });

  it.each(["walkthrough", "node"] as const)("requires existing write permission before checking media in %s Notes", async scope => {
    const session = createSessionClient();
    const admin = createAdminClient({ data: null, error: null });
    arrangeAuthorized(session, admin);
    mocks.authorizeWalkthroughAction.mockResolvedValue(null);
    const text = nativeNotesContent({ media: [{ kind: "video" }], includeDrawing: false });

    const result = scope === "walkthrough"
      ? await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", text })
      : await upsertNodeNotesAction({ nodeId: "node-1", text });

    expect(result).toMatchObject({ ok: false });
    expect(mocks.assertNotesMediaAccess).not.toHaveBeenCalled();
    expect(mocks.createSupabaseAdminClient).not.toHaveBeenCalled();
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it.each(["walkthrough", "node"] as const)("authorizes deleted attachment undo history when saving %s Notes", async scope => {
    const session = createSessionClient();
    const admin = createAdminClient({ data: [{ note_id: "retained-note", updated_at: "2026-10-13T03:15:00Z" }], error: null });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue(null);
    const text = nativeNotesContent({ media: [{ kind: "audio", retainedOnly: true }], includeDrawing: false });

    const result = scope === "walkthrough"
      ? await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", text })
      : await upsertNodeNotesAction({ nodeId: "node-1", text });

    expect(result).toEqual({ ok: true, updatedAt: "2026-10-13T03:15:00Z" });
    expect(mocks.assertNotesMediaAccess).toHaveBeenCalledExactlyOnceWith({
      supabase: session, userId: "member-1",
      scope: { walkthroughId: "walk-1", nodeId: scope === "walkthrough" ? null : "node-1" },
      references: [{ ref: nativeMediaRef("audio"), kind: "audio", retainedOnly: true }],
    });
    expect(admin.rpcCalls[0].args.p_text).toBe(text);
  });

  it.each([
    {},
    true,
    [{ note_id: "note-1" }],
    [{ note_id: null, updated_at: "2026-07-14T12:01:00Z" }],
    [{ note_id: "note-1", updated_at: "not a timestamp" }],
    [
      { note_id: "note-1", updated_at: "2026-07-14T12:01:00Z" },
      { note_id: "note-2", updated_at: "2026-07-14T12:01:00Z" },
    ],
  ].map((data) => ({ data })))("does not acknowledge malformed RPC commit metadata: %j", async ({ data }) => {
    const session = createSessionClient();
    const admin = createAdminClient({ data, error: null });
    arrangeAuthorized(session, admin);
    mocks.findActiveWalkthroughRecording.mockResolvedValue(null);

    const input = { text: '{"type":"doc","content":[]}' };
    const walkthroughResult = await upsertWalkthroughNotesAction({ walkthroughId: "walk-1", ...input });
    const nodeResult = await upsertNodeNotesAction({ nodeId: "node-1", ...input });

    expect(walkthroughResult).toEqual({ ok: false, reason: "Could not save notes." });
    expect(nodeResult).toEqual({ ok: false, reason: "Could not save notes." });
  });

  it.each(["walkthrough", "node"] as const)(
    "reloads acknowledged native %s notes through the staged server read model without a local recovery copy",
    async (scope) => {
      vi.useFakeTimers();
      const savedRows: Array<Record<string, unknown>> = [];
      const session = createSessionClient(() => savedRows);
      const admin = createAdminClient({ data: null, error: null });
      admin.rpc.mockImplementation(async (name, args) => {
        admin.rpcCalls.push({ name, args });
        savedRows.splice(0, savedRows.length, {
          id: "persisted-native-note",
          walkthrough_id: args.p_walkthrough_id,
          node_id: args.p_node_id,
          floor_id: null,
          input_kind: args.p_input_kind,
          text: args.p_text,
          updated_at: "2026-10-11T01:39:44.528941Z",
          created_during_recording_id: null,
        });
        return {
          data: [{ note_id: "persisted-native-note", updated_at: "2026-10-11T01:39:44.528941Z" }],
          error: null,
        };
      });
      arrangeAuthorized(session, admin);
      mocks.findActiveWalkthroughRecording.mockResolvedValue(null);
      const text = nativeNotesContent();
      const initial = await getWalkthroughDetails("walk-1", { detailLevel: "initial" });
      expect(initial?.walkthroughNotes).toBeNull();
      const source = {
        notes: initial?.walkthroughNotes ?? null,
        nodeNotes: initial?.nodeNotes["node-1"] ?? null,
      };
      const dispatch = vi.fn();
      const useNotes = ({ notes, nodeNotes }: typeof source) => {
        const walkthrough = useGlobalWorkspaceNotes({ walkthroughId: "walk-1", notes, dispatch });
        const node = usePopupNotes({ walkthroughId: "walk-1", nodeId: "node-1", notes: nodeNotes, dispatch });
        return scope === "walkthrough" ? walkthrough : node;
      };
      const firstPage = renderHook(useNotes, { initialProps: source });

      act(() => { firstPage.result.current.handleNotesChange(text); });
      await act(async () => { vi.advanceTimersByTime(750); });

      const key = scope === "walkthrough" ? draftKey.drawer("walk-1") : draftKey.node("walk-1", "node-1", "notes");
      expect(firstPage.result.current.saveState).toBe("saved");
      expect(window.localStorage.getItem(key)).toBeNull();
      expect(savedRows[0]?.text).toBe(text);
      expect(admin.rpcCalls[0]).toMatchObject({ name: "upsert_walkthrough_note_content", args: { p_text: text } });
      await act(async () => { firstPage.unmount(); });

      // A fresh page first receives the deliberately body-free initial payload.
      // Only the authenticated full read can supply the saved native bytes.
      const refreshedInitial = await getWalkthroughDetails("walk-1", { detailLevel: "initial" });
      const refreshedPage = renderHook(useNotes, {
        initialProps: {
          notes: refreshedInitial?.walkthroughNotes ?? null,
          nodeNotes: refreshedInitial?.nodeNotes["node-1"] ?? null,
        },
      });
      expect(refreshedPage.result.current.content).toBeNull();
      const full = await getWalkthroughDetails("walk-1", { detailLevel: "full" });
      expect(full?.notes[0]?.text).toBe(text);
      expect(parseNotesDocument(full?.notes[0]?.text).kind).toBe("canvas");
      refreshedPage.rerender({
        notes: full?.walkthroughNotes ?? null,
        nodeNotes: full?.nodeNotes["node-1"] ?? null,
      });

      expect(refreshedPage.result.current.content).toBe(text);
      await act(async () => { vi.advanceTimersByTime(5_000); });
      expect(admin.rpcCalls).toHaveLength(1);
      expect(window.localStorage.getItem(key)).toBeNull();
    },
  );
});

function arrangeAuthorized(
  session: ReturnType<typeof createSessionClient>,
  admin: ReturnType<typeof createAdminClient>,
) {
  mocks.requireUser.mockResolvedValue({ id: "member-1" });
  mocks.createClient.mockResolvedValue(session);
  mocks.createSupabaseAdminClient.mockReturnValue(admin);
  mocks.assertSafeTipTapContentJsonString.mockReturnValue({ ok: true });
  mocks.assertNotesMediaAccess.mockResolvedValue({ ok: true });
  mocks.authorizeWalkthroughAction.mockResolvedValue({
    walkthroughId: "walk-1",
    organizationId: "org-1",
    actorId: "member-1",
    canRead: true,
    canWrite: true,
    canManage: false,
  });
}

function createSessionClient(noteRows: () => Array<Record<string, unknown>> = () => []) {
  const tables: string[] = [];
  const client = {
    tables,
    from(table: string) {
      tables.push(table);
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        is: vi.fn(() => builder),
        in: vi.fn(() => builder),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => ({
          data: table === "walkthroughs" ? {
            id: "walk-1", name: "Saved Notes test", address: null, status: "draft",
            updated_at: "2026-10-11T01:00:00Z", owner_id: "member-1",
          } : null,
          error: null,
        })),
        single: vi.fn(async () => ({
          data:
            table === "nodes"
              ? { id: "node-1", walkthrough_id: "walk-1" }
              : null,
          error: null,
        })),
        then: (resolve: (result: { data: Array<Record<string, unknown>>; error: null }) => unknown) =>
          Promise.resolve({ data: table === "notes" ? noteRows() : [], error: null as null }).then(resolve),
      };
      return builder;
    },
  };
  return client;
}

type NativeMediaKind = "photo" | "video" | "audio";
function nativeMediaRef(kind: NativeMediaKind) {
  const suffix = { photo: "1", video: "2", audio: "3" }[kind];
  return `walkthru-media:00000000-0000-4000-8000-00000000000${suffix}`;
}

function nativeNotesContent(options: { media?: Array<{ kind: NativeMediaKind; retainedOnly?: boolean }>; includeDrawing?: boolean } = {}) {
  const doc = new Y.Doc({ gc: false });
  const blocks = doc.getMap<Y.Map<unknown>>("blocks");
  const addBlock = (id: string, flavour: string, version: number, children: string[] = []) => {
    const block = new Y.Map<unknown>([
      ["sys:id", id], ["sys:flavour", flavour], ["sys:version", version],
      ["sys:children", Y.Array.from(children)],
    ]);
    blocks.set(id, block);
    return block;
  };
  try {
    doc.transact(() => {
      addBlock("page", "affine:page", 2, ["surface", "note"]).set("prop:title", new Y.Text());
      const surface = addBlock("surface", "affine:surface", 5);
      surface.set("prop:elements", new Y.Map<unknown>([
        ["type", NOTES_NATIVE_BOX_TYPE], ["value", new Y.Map<unknown>(options.includeDrawing === false ? [] : [
          ["persisted-shape", new Y.Map<unknown>([
            ["id", "persisted-shape"], ["type", "shape"], ["xywh", "[120,80,160,90]"],
            ["strokeWidth", 2], ["fillColor", "#fff"],
            ["text", new Y.Text("Drawing label also survives")],
          ])],
        ])],
      ]));
      addBlock("note", "affine:note", 1, ["paragraph"]).set("prop:xywh", "[0,0,600,160]");
      const paragraph = addBlock("paragraph", "affine:paragraph", 1);
      paragraph.set("prop:type", "text");
      paragraph.set("prop:text", new Y.Text("Native Notes survives a server reload"));
      for (const { kind, retainedOnly } of options.media ?? []) {
        const id = `media-${kind}`;
        const media = addBlock(id, kind === "photo" ? "affine:image" : "affine:attachment", 1);
        const children = surface.get("sys:children") as Y.Array<string>;
        children.push([id]);
        media.set("prop:sourceId", nativeMediaRef(kind));
        media.set("prop:size", 128);
        media.set("prop:xywh", "[32,32,200,120]");
        media.set("prop:index", "a0");
        media.set("prop:rotate", 0);
        media.set("prop:caption", "");
        if (kind === "photo") {
          media.set("prop:width", 320);
          media.set("prop:height", 240);
        } else {
          media.set("prop:name", kind === "audio" ? "Site recording.wav" : "Site recording.webm");
          media.set("prop:type", kind === "audio" ? "audio/wav" : "video/webm");
          media.set("prop:embed", true);
          media.set("prop:style", kind === "audio" ? "horizontalThin" : "video");
          media.set("prop:footnoteIdentifier", null);
        }
        if (retainedOnly) {
          blocks.delete(id);
          children.delete(children.length - 1, 1);
        }
      }
    });
    return serializeNotesDocument({
      type: "walkthru-notes", version: 1, engine: "blocksuite", engineVersion: NOTES_ENGINE_VERSION,
      update: Buffer.from(Y.encodeStateAsUpdate(doc)).toString("base64"),
      summary: notesBlockSnapshotSummary(blocks.toJSON()),
    });
  } finally {
    doc.destroy();
  }
}

function createAdminClient(result: {
  data: unknown;
  error: { message: string } | null;
}) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return {
    rpcCalls,
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      rpcCalls.push({ name, args });
      return result;
    }),
  };
}
