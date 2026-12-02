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

describe("note version conflict handling (#579)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("passes p_expected_version and returns the new version on walkthrough note save", async () => {
    const session = createSessionClient();
    const admin = createAdminClient({
      data: [{ note_id: "note-1", updated_at: "2026-12-02T10:00:00Z", version: 3 }],
      error: null,
    });
    arrangeAuthorized(session, admin);

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walk-1",
      text: '{"type":"doc","content":[]}',
      expectedVersion: 2,
    });

    expect(result).toEqual({
      ok: true,
      updatedAt: "2026-12-02T10:00:00Z",
      version: 3,
    });
    expect(admin.rpcCalls).toEqual([
      {
        name: "upsert_walkthrough_note_content",
        args: {
          p_actor_id: "member-1",
          p_walkthrough_id: "walk-1",
          p_node_id: null,
          p_text: '{"type":"doc","content":[]}',
          p_input_kind: "typed",
          p_created_during_recording_id: null,
          p_client_id: "note-client-id",
          p_expected_version: 2,
        },
      },
    ]);
  });

  it("returns the newer stored note payload when a stale write hits PT409", async () => {
    const newerDoc = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Bring the 12-foot ladder for the west stair." }],
        },
      ],
    });
    const staleDoc = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Confirm door wiring on the west wall." }],
        },
      ],
    });
    const session = createSessionClient({
      storedNote: {
        text: newerDoc,
        version: 3,
        updated_at: "2026-12-02T10:05:00Z",
        input_kind: "typed",
      },
    });
    const admin = createAdminClient({
      data: null,
      error: { code: "PT409", message: "note version conflict" },
    });
    arrangeAuthorized(session, admin);

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walk-1",
      text: staleDoc,
      expectedVersion: 2,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Notes changed in another session. Review both versions to merge.",
      conflict: {
        currentText: newerDoc,
        currentVersion: 3,
        currentUpdatedAt: "2026-12-02T10:05:00Z",
      },
    });
  });

  it("reconciles a lost-reply retry as saved when stored note matches the retried text", async () => {
    const retriedDoc = JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "Confirm door wiring on the west wall." }],
        },
      ],
    });
    const session = createSessionClient({
      storedNote: {
        text: retriedDoc,
        version: 3,
        updated_at: "2026-12-02T10:06:00Z",
        input_kind: "typed",
      },
    });
    const admin = createAdminClient({
      data: null,
      error: { code: "PT409", message: "note version conflict" },
    });
    arrangeAuthorized(session, admin);

    const result = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: retriedDoc,
      expectedVersion: 2,
    });

    expect(result).toEqual({
      ok: true,
      updatedAt: "2026-12-02T10:06:00Z",
      version: 3,
    });
  });

  it("rejects negative or non-integer expectedVersion before calling the RPC", async () => {
    const session = createSessionClient();
    const admin = createAdminClient({ data: null, error: null });
    arrangeAuthorized(session, admin);

    const negative = await upsertWalkthroughNotesAction({
      walkthroughId: "walk-1",
      text: '{"type":"doc","content":[]}',
      expectedVersion: -1,
    });
    const fractional = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: '{"type":"doc","content":[]}',
      expectedVersion: 1.5,
    });

    expect(negative).toEqual({ ok: false, reason: "Invalid note version." });
    expect(fractional).toEqual({ ok: false, reason: "Invalid note version." });
    expect(admin.rpcCalls).toHaveLength(0);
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
  mocks.findActiveWalkthroughRecording.mockResolvedValue(null);
  mocks.authorizeWalkthroughAction.mockResolvedValue({
    walkthroughId: "walk-1",
    organizationId: "org-1",
    actorId: "member-1",
    canRead: true,
    canWrite: true,
    canManage: false,
  });
}

function createSessionClient(options?: {
  storedNote?: {
    text: string;
    version: number;
    updated_at: string;
    input_kind: string;
  } | null;
}) {
  const client = {
    from(table: string) {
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
        maybeSingle: vi.fn(async () => ({
          data: table === "notes" ? (options?.storedNote ?? null) : null,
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
  error: { code?: string; message: string } | null;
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
