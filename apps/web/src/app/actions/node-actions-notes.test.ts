import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  requireUser: vi.fn(),
  authorizeWalkthroughAction: vi.fn(),
  findActiveWalkthroughRecording: vi.fn(),
  assertSafeTipTapContentJsonString: vi.fn(),
}));

vi.mock("node:crypto", () => ({
  randomUUID: () => "note-client-id",
}));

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

import {
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "./node-actions";

describe("atomic note actions", () => {
  afterEach(() => {
    vi.clearAllMocks();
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
});

function arrangeAuthorized(
  session: ReturnType<typeof createSessionClient>,
  admin: ReturnType<typeof createAdminClient>,
) {
  mocks.requireUser.mockResolvedValue({ id: "member-1" });
  mocks.createClient.mockResolvedValue(session);
  mocks.createSupabaseAdminClient.mockReturnValue(admin);
  mocks.assertSafeTipTapContentJsonString.mockReturnValue({ ok: true });
  mocks.authorizeWalkthroughAction.mockResolvedValue({
    walkthroughId: "walk-1",
    organizationId: "org-1",
    actorId: "member-1",
    canRead: true,
    canWrite: true,
    canManage: false,
  });
}

function createSessionClient() {
  const tables: string[] = [];
  const client = {
    tables,
    from(table: string) {
      tables.push(table);
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        is: vi.fn(() => builder),
        single: vi.fn(async () => ({
          data:
            table === "nodes"
              ? { id: "node-1", walkthrough_id: "walk-1" }
              : null,
          error: null,
        })),
      };
      return builder;
    },
  };
  return client;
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
