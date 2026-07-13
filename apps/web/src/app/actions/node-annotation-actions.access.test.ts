import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  resolveWalkthroughAccess: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ requireUser: mocks.requireUser }));
vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/lib/walkthrough-access", () => ({
  resolveWalkthroughAccess: mocks.resolveWalkthroughAccess,
}));

import {
  createNodeAction,
  deleteNodeAction,
  updateNodeAction,
  upsertNodeNotesAction,
  upsertWalkthroughNotesAction,
} from "./node-actions";
import {
  createAnnotationAction,
  deleteAnnotationAction,
  updateAnnotationAction,
} from "./annotation-actions";

type DbResult = {
  data: unknown;
  error: { message: string } | null;
};

type OperationKind = "select" | "insert" | "update" | "delete";

type Filter = {
  method: "eq" | "is";
  column: string;
  value: unknown;
};

type Operation = {
  table: string;
  kind: OperationKind;
  payload?: unknown;
  columns?: string;
  filters: Filter[];
};

function createSupabaseFake() {
  const operations: Operation[] = [];
  const results = new Map<string, DbResult[]>();

  function enqueue(
    table: string,
    kind: OperationKind,
    ...queued: DbResult[]
  ) {
    const key = `${table}:${kind}`;
    results.set(key, [...(results.get(key) ?? []), ...queued]);
  }

  function take(table: string, kind: OperationKind): DbResult {
    const key = `${table}:${kind}`;
    return results.get(key)?.shift() ?? { data: null, error: null };
  }

  const from = vi.fn((table: string) => {
    let kind: OperationKind | null = null;
    let payload: unknown;
    let columns: string | undefined;
    const filters: Filter[] = [];
    let recorded = false;

    const record = () => {
      const resolvedKind = kind ?? "select";
      if (!recorded) {
        operations.push({
          table,
          kind: resolvedKind,
          payload,
          columns,
          filters: [...filters],
        });
        recorded = true;
      }
      return take(table, resolvedKind);
    };

    const builder: Record<string, unknown> = {};
    builder.select = vi.fn((selected: string) => {
      kind ??= "select";
      columns = selected;
      return builder;
    });
    builder.insert = vi.fn((value: unknown) => {
      kind = "insert";
      payload = value;
      return builder;
    });
    builder.update = vi.fn((value: unknown) => {
      kind = "update";
      payload = value;
      return builder;
    });
    builder.delete = vi.fn(() => {
      kind = "delete";
      return builder;
    });
    builder.eq = vi.fn((column: string, value: unknown) => {
      filters.push({ method: "eq", column, value });
      return builder;
    });
    builder.is = vi.fn((column: string, value: unknown) => {
      filters.push({ method: "is", column, value });
      return builder;
    });
    builder.order = vi.fn(() => builder);
    builder.limit = vi.fn(() => builder);
    builder.single = vi.fn(async () => record());
    builder.maybeSingle = vi.fn(async () => record());
    builder.then = (
      resolve: (value: DbResult) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(record()).then(resolve, reject);

    return builder;
  });

  const rpc = vi.fn(async () => ({
    data: [
      {
        id: "node-1",
        title: "Node 1",
        page_index: 0,
        x_pct: 0.25,
        y_pct: 0.75,
        floor_id: "floor-1",
        walkthrough_id: "walkthrough-1",
        node_type_id: null,
        updated_at: "2026-07-12T12:00:00.000Z",
      },
    ],
    error: null,
  }));
  const storageRemove = vi.fn(
    async (): Promise<DbResult> => ({ data: [], error: null }),
  );
  const storageFrom = vi.fn(() => ({ remove: storageRemove }));
  const client = { from, rpc, storage: { from: storageFrom } };

  return {
    client,
    enqueue,
    operations,
    rpc,
    storageRemove,
  };
}

const personalOwnerAccess = {
  walkthroughId: "walkthrough-1",
  ownerId: "personal-owner",
  organizationId: null,
  actorId: "personal-owner",
  actorRole: "owner" as const,
  canRead: true,
  canWrite: true,
  canManage: true,
};

const organizationMemberAccess = {
  walkthroughId: "walkthrough-1",
  ownerId: "organization-owner",
  organizationId: "organization-1",
  actorId: "organization-member",
  actorRole: "member" as const,
  canRead: true,
  canWrite: true,
  canManage: false,
};

const removedMemberAccess = {
  ...organizationMemberAccess,
  actorRole: null,
  canRead: false,
  canWrite: false,
};

const validStroke = {
  points: [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.3, yPct: 0.4 },
  ],
  color: "#111111",
  opacity: 1,
  widthPx: 2,
};

const validNodeInput = {
  walkthroughId: "walkthrough-1",
  floorId: "floor-1",
  pageIndex: 0,
  xPct: 0.25,
  yPct: 0.75,
};

let fake: ReturnType<typeof createSupabaseFake>;

function enqueueFloor(
  floorId = "floor-1",
  walkthroughId = "walkthrough-1",
) {
  fake.enqueue("floors", "select", {
    data: { id: floorId, walkthrough_id: walkthroughId },
    error: null,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  fake = createSupabaseFake();
  mocks.createClient.mockResolvedValue(fake.client);
  mocks.requireUser.mockResolvedValue({ id: "legacy-request-user" });
  mocks.resolveWalkthroughAccess.mockResolvedValue(personalOwnerAccess);
});

describe("node actions walkthrough access", () => {
  it("creates a personal-owner node with the resolver's actor id", async () => {
    enqueueFloor();

    const result = await createNodeAction(validNodeInput);

    expect(result.ok).toBe(true);
    expect(mocks.resolveWalkthroughAccess).toHaveBeenCalledWith({
      supabase: fake.client,
      walkthroughId: "walkthrough-1",
    });
    expect(fake.rpc).toHaveBeenCalledWith(
      "create_node_with_auto_name",
      expect.objectContaining({ p_owner_id: "personal-owner" }),
    );
  });

  it("creates an organization-member node as the actor, not the parent owner", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();

    const result = await createNodeAction(validNodeInput);

    expect(result.ok).toBe(true);
    expect(fake.rpc).toHaveBeenCalledWith(
      "create_node_with_auto_name",
      expect.objectContaining({ p_owner_id: "organization-member" }),
    );
  });

  it("lets an organization member apply an organization node type", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    fake.enqueue("node_types", "select", {
      data: {
        id: "organization-type",
        owner_id: "organization-owner",
        organization_id: "organization-1",
        walkthrough_id: null,
      },
      error: null,
    });

    const result = await createNodeAction({
      ...validNodeInput,
      nodeTypeId: "organization-type",
    });

    expect(result.ok).toBe(true);
    expect(fake.rpc).toHaveBeenCalledWith(
      "create_node_with_auto_name",
      expect.objectContaining({ p_node_type_id: "organization-type" }),
    );
  });

  it("rejects a node type that belongs to another walkthrough", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    fake.enqueue("node_types", "select", {
      data: {
        id: "other-walkthrough-type",
        owner_id: "organization-owner",
        organization_id: "organization-1",
        walkthrough_id: "walkthrough-2",
      },
      error: null,
    });

    const result = await createNodeAction({
      ...validNodeInput,
      nodeTypeId: "other-walkthrough-type",
    });

    expect(result).toEqual({ ok: false, reason: "Node type not found." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects an actor-owned node type from another organization", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    fake.enqueue("node_types", "select", {
      data: {
        id: "other-organization-type",
        owner_id: "organization-member",
        organization_id: "organization-2",
        walkthrough_id: null,
      },
      error: null,
    });

    const result = await createNodeAction({
      ...validNodeInput,
      nodeTypeId: "other-organization-type",
    });

    expect(result).toEqual({ ok: false, reason: "Node type not found." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects an actor-owned organization type from a personal walkthrough", async () => {
    enqueueFloor();
    fake.enqueue("node_types", "select", {
      data: {
        id: "organization-type",
        owner_id: "personal-owner",
        organization_id: "organization-2",
        walkthrough_id: null,
      },
      error: null,
    });

    const result = await createNodeAction({
      ...validNodeInput,
      nodeTypeId: "organization-type",
    });

    expect(result).toEqual({ ok: false, reason: "Node type not found." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects another person's node type from a personal walkthrough", async () => {
    enqueueFloor();
    fake.enqueue("node_types", "select", {
      data: {
        id: "other-personal-type",
        owner_id: "another-person",
        organization_id: null,
        walkthrough_id: null,
      },
      error: null,
    });

    const result = await createNodeAction({
      ...validNodeInput,
      nodeTypeId: "other-personal-type",
    });

    expect(result).toEqual({ ok: false, reason: "Node type not found." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects a node floor from another walkthrough", async () => {
    enqueueFloor("floor-2", "walkthrough-2");

    const result = await createNodeAction({
      ...validNodeInput,
      floorId: "floor-2",
    });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects a removed organization member before node creation", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);

    const result = await createNodeAction(validNodeInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("rejects a deleted or missing parent before node creation", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(null);

    const result = await createNodeAction(validNodeInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("fails closed without leaking an access-provider error", async () => {
    mocks.resolveWalkthroughAccess.mockRejectedValue(
      new Error("provider host and table details"),
    );

    const result = await createNodeAction(validNodeInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("scopes collaborator updates through the node's canonical parent", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-owner",
      },
      error: null,
    });
    fake.enqueue("nodes", "update", {
      data: { updated_at: "2026-07-12T13:00:00.000Z" },
      error: null,
    });

    const result = await updateNodeAction({
      nodeId: "node-1",
      title: "Collaborator edit",
    });

    expect(result.ok).toBe(true);
    const update = fake.operations.find(
      (operation) => operation.table === "nodes" && operation.kind === "update",
    );
    expect(update?.filters).toContainEqual({
      method: "eq",
      column: "walkthrough_id",
      value: "walkthrough-1",
    });
    expect(update?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
    expect(update?.payload).not.toEqual(
      expect.objectContaining({ owner_id: expect.anything() }),
    );
  });

  it("rejects a removed member before updating the resolved node", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-owner",
      },
      error: null,
    });

    const result = await updateNodeAction({
      nodeId: "node-1",
      title: "Disallowed edit",
    });

    expect(result).toEqual({ ok: false, reason: "Node unavailable." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "nodes" && operation.kind === "update",
      ),
    ).toBe(false);
  });

  it("rejects moving a node to a floor from another walkthrough", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-member",
      },
      error: null,
    });
    enqueueFloor("floor-2", "walkthrough-2");

    const result = await updateNodeAction({
      nodeId: "node-1",
      floorId: "floor-2",
    });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "nodes" && operation.kind === "update",
      ),
    ).toBe(false);
  });

  it("rejects an empty provided floor instead of silently ignoring it", async () => {
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "personal-owner",
      },
      error: null,
    });
    fake.enqueue("floors", "select", { data: null, error: null });

    const result = await updateNodeAction({ nodeId: "node-1", floorId: "" });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
  });

  it("attributes a collaborator's new node note to the actor and canonical organization", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: { id: "node-1", walkthrough_id: "walkthrough-1" },
      error: null,
    });
    fake.enqueue("notes", "select", { data: null, error: null });
    fake.enqueue("audio_recordings", "select", { data: null, error: null });
    fake.enqueue("notes", "insert", {
      data: { updated_at: "2026-07-12T14:00:00.000Z" },
      error: null,
    });

    const result = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result.ok).toBe(true);
    const insert = fake.operations.find(
      (operation) => operation.table === "notes" && operation.kind === "insert",
    );
    expect(insert?.payload).toEqual(
      expect.objectContaining({
        owner_id: "organization-member",
        organization_id: "organization-1",
        walkthrough_id: "walkthrough-1",
      }),
    );
  });

  it("updates the canonical existing node note instead of creating an actor duplicate", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: { id: "node-1", walkthrough_id: "walkthrough-1" },
      error: null,
    });
    fake.enqueue("notes", "select", {
      data: { id: "owner-note" },
      error: null,
    });
    fake.enqueue("audio_recordings", "select", { data: null, error: null });
    fake.enqueue("notes", "update", {
      data: { updated_at: "2026-07-12T14:30:00.000Z" },
      error: null,
    });

    const result = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result.ok).toBe(true);
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "notes" && operation.kind === "insert",
      ),
    ).toBe(false);
    const noteLookup = fake.operations.find(
      (operation) => operation.table === "notes" && operation.kind === "select",
    );
    expect(noteLookup?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
    const update = fake.operations.find(
      (operation) => operation.table === "notes" && operation.kind === "update",
    );
    expect(update?.filters).toContainEqual({
      method: "eq",
      column: "walkthrough_id",
      value: "walkthrough-1",
    });
  });

  it("does not create a duplicate node note when the canonical lookup fails", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-owner",
      },
      error: null,
    });
    fake.enqueue("notes", "select", {
      data: null,
      error: { message: "multiple active rows" },
    });

    const result = await upsertNodeNotesAction({
      nodeId: "node-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result).toEqual({ ok: false, reason: "Note unavailable." });
    expect(
      fake.operations.some(
        (operation) => operation.table === "notes" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("attributes new walkthrough notes to the actor and canonical organization", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("notes", "select", { data: null, error: null });
    fake.enqueue("audio_recordings", "select", { data: null, error: null });
    fake.enqueue("notes", "insert", {
      data: { updated_at: "2026-07-12T15:00:00.000Z" },
      error: null,
    });

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walkthrough-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result.ok).toBe(true);
    const insert = fake.operations.find(
      (operation) => operation.table === "notes" && operation.kind === "insert",
    );
    expect(insert?.payload).toEqual(
      expect.objectContaining({
        owner_id: "organization-member",
        organization_id: "organization-1",
        walkthrough_id: "walkthrough-1",
      }),
    );
  });

  it("does not create a duplicate walkthrough note when the canonical lookup fails", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("notes", "select", {
      data: null,
      error: { message: "multiple active rows" },
    });

    const result = await upsertWalkthroughNotesAction({
      walkthroughId: "walkthrough-1",
      text: '{"type":"doc","content":[]}',
    });

    expect(result).toEqual({ ok: false, reason: "Note unavailable." });
    expect(
      fake.operations.some(
        (operation) => operation.table === "notes" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("keeps cross-author node deletion disabled until cleanup is transactional", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-owner",
      },
      error: null,
    });

    const result = await deleteNodeAction({ nodeId: "node-1" });

    expect(result).toEqual({ ok: false, reason: "Node deletion unavailable." });
    expect(fake.operations).toHaveLength(1);
    expect(fake.storageRemove).not.toHaveBeenCalled();
  });

  it("fails before mutation when an actor-owned node has cross-author children", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-member",
      },
      error: null,
    });
    fake.enqueue("notes", "select", {
      data: [{ owner_id: "organization-owner" }],
      error: null,
    });
    fake.enqueue("media_assets", "select", {
      data: [
        {
          owner_id: "organization-member",
          storage_path: "organization-member/walkthrough-1/member.png",
        },
      ],
      error: null,
    });

    const result = await deleteNodeAction({ nodeId: "node-1" });

    expect(result).toEqual({ ok: false, reason: "Node deletion unavailable." });
    expect(
      fake.operations.some((operation) => operation.kind === "update"),
    ).toBe(false);
    expect(fake.storageRemove).not.toHaveBeenCalled();
  });

  it.each(["notes", "media_assets"] as const)(
    "fails before mutation when the %s inventory cannot be proven complete",
    async (failedTable) => {
      fake.enqueue("nodes", "select", {
        data: {
          id: "node-1",
          walkthrough_id: "walkthrough-1",
          owner_id: "personal-owner",
        },
        error: null,
      });
      fake.enqueue("notes", "select", {
        data: [],
        error:
          failedTable === "notes" ? { message: "lookup failed" } : null,
      });
      fake.enqueue("media_assets", "select", {
        data: [],
        error:
          failedTable === "media_assets"
            ? { message: "lookup failed" }
            : null,
      });

      const result = await deleteNodeAction({ nodeId: "node-1" });

      expect(result).toEqual({
        ok: false,
        reason: "Node deletion unavailable.",
      });
      expect(
        fake.operations.some((operation) => operation.kind === "update"),
      ).toBe(false);
    },
  );

  it("deletes an actor-owned node only when every dependent row is actor-owned", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "organization-member",
      },
      error: null,
    });
    fake.enqueue("notes", "select", {
      data: [{ owner_id: "organization-member" }],
      error: null,
    });
    fake.enqueue("media_assets", "select", {
      data: [
        {
          owner_id: "organization-member",
          storage_path: "organization-member/walkthrough-1/member.png",
        },
      ],
      error: null,
    });
    fake.enqueue("nodes", "update", { data: { id: "node-1" }, error: null });
    fake.enqueue("notes", "update", { data: [{ id: "note-1" }], error: null });
    fake.enqueue("media_assets", "update", {
      data: [{ id: "media-1" }],
      error: null,
    });

    const result = await deleteNodeAction({ nodeId: "node-1" });

    expect(result).toEqual({ ok: true });
    for (const table of ["nodes", "notes", "media_assets"]) {
      const update = fake.operations.find(
        (operation) => operation.table === table && operation.kind === "update",
      );
      expect(update?.filters).toContainEqual({
        method: "eq",
        column: "walkthrough_id",
        value: "walkthrough-1",
      });
      expect(update?.filters).toContainEqual({
        method: "eq",
        column: "owner_id",
        value: "organization-member",
      });
    }
    expect(fake.storageRemove).toHaveBeenCalledWith([
      "organization-member/walkthrough-1/member.png",
    ]);
    const mediaLookup = fake.operations.find(
      (operation) =>
        operation.table === "media_assets" && operation.kind === "select",
    );
    expect(mediaLookup?.columns).toBe("owner_id,storage_path");
  });

  it("does not report success when dependent cleanup fails", async () => {
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "personal-owner",
      },
      error: null,
    });
    fake.enqueue("notes", "select", { data: [], error: null });
    fake.enqueue("media_assets", "select", { data: [], error: null });
    fake.enqueue("nodes", "update", { data: { id: "node-1" }, error: null });
    fake.enqueue("notes", "update", {
      data: null,
      error: { message: "notes update failed" },
    });

    const result = await deleteNodeAction({ nodeId: "node-1" });

    expect(result).toEqual({ ok: false, reason: "Delete failed." });
    expect(fake.storageRemove).not.toHaveBeenCalled();
  });

  it("does not report success when storage cleanup fails", async () => {
    fake.enqueue("nodes", "select", {
      data: {
        id: "node-1",
        walkthrough_id: "walkthrough-1",
        owner_id: "personal-owner",
      },
      error: null,
    });
    fake.enqueue("notes", "select", { data: [], error: null });
    fake.enqueue("media_assets", "select", {
      data: [
        {
          owner_id: "personal-owner",
          storage_path: "personal-owner/walkthrough-1/media.png",
        },
      ],
      error: null,
    });
    fake.enqueue("nodes", "update", { data: { id: "node-1" }, error: null });
    fake.enqueue("notes", "update", { data: [], error: null });
    fake.enqueue("media_assets", "update", {
      data: [{ id: "media-1" }],
      error: null,
    });
    fake.storageRemove.mockResolvedValueOnce({
      data: null,
      error: { message: "storage unavailable" },
    });

    const result = await deleteNodeAction({ nodeId: "node-1" });

    expect(result).toEqual({ ok: false, reason: "Delete failed." });
  });
});

describe("annotation actions walkthrough access", () => {
  const createInput = {
    walkthroughId: "walkthrough-1",
    floorId: "floor-1",
    pageIndex: 0,
    kind: "pen" as const,
    stroke: validStroke,
  };

  function enqueueCreatedAnnotation() {
    fake.enqueue("annotations", "insert", {
      data: {
        id: "annotation-1",
        walkthrough_id: "walkthrough-1",
        floor_id: "floor-1",
        page_index: 0,
        kind: "pen",
        stroke: validStroke,
        updated_at: "2026-07-12T16:00:00.000Z",
      },
      error: null,
    });
  }

  it("creates a personal-owner annotation with canonical attribution", async () => {
    enqueueFloor();
    enqueueCreatedAnnotation();

    const result = await createAnnotationAction(createInput);

    expect(result.ok).toBe(true);
    const insert = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "insert",
    );
    expect(insert?.payload).toEqual(
      expect.objectContaining({
        owner_id: "personal-owner",
        organization_id: null,
      }),
    );
  });

  it("creates an organization-member annotation with actor and tenant attribution", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    enqueueCreatedAnnotation();

    const result = await createAnnotationAction(createInput);

    expect(result.ok).toBe(true);
    const insert = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "insert",
    );
    expect(insert?.payload).toEqual(
      expect.objectContaining({
        owner_id: "organization-member",
        organization_id: "organization-1",
      }),
    );
  });

  it("rejects an annotation floor from another walkthrough", async () => {
    enqueueFloor("floor-2", "walkthrough-2");

    const result = await createAnnotationAction({
      ...createInput,
      floorId: "floor-2",
    });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("rejects an empty non-null annotation floor", async () => {
    fake.enqueue("floors", "select", { data: null, error: null });

    const result = await createAnnotationAction({
      ...createInput,
      floorId: "",
    });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
  });

  it("rejects a removed organization member before annotation creation", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.operations).toHaveLength(0);
  });

  it("rejects a deleted or missing parent before annotation creation", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(null);

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.operations).toHaveLength(0);
  });

  it("fails closed without leaking an annotation access-provider error", async () => {
    mocks.resolveWalkthroughAccess.mockRejectedValue(
      new Error("provider host and table details"),
    );

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({ ok: false, reason: "Walkthrough unavailable." });
    expect(fake.operations).toHaveLength(0);
  });

  it("scopes collaborator annotation updates through the canonical parent", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("annotations", "select", {
      data: { id: "annotation-1", walkthrough_id: "walkthrough-1" },
      error: null,
    });
    fake.enqueue("annotations", "update", {
      data: { updated_at: "2026-07-12T17:00:00.000Z" },
      error: null,
    });

    const result = await updateAnnotationAction({
      annotationId: "annotation-1",
      stroke: validStroke,
    });

    expect(result.ok).toBe(true);
    const update = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "update",
    );
    expect(update?.filters).toContainEqual({
      method: "eq",
      column: "walkthrough_id",
      value: "walkthrough-1",
    });
    expect(update?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
  });

  it("rejects a removed member before updating the resolved annotation", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);
    fake.enqueue("annotations", "select", {
      data: { id: "annotation-1", walkthrough_id: "walkthrough-1" },
      error: null,
    });

    const result = await updateAnnotationAction({
      annotationId: "annotation-1",
      stroke: validStroke,
    });

    expect(result).toEqual({ ok: false, reason: "Annotation unavailable." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "update",
      ),
    ).toBe(false);
  });

  it("scopes collaborator annotation deletes through the canonical parent", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    fake.enqueue("annotations", "select", {
      data: { id: "annotation-1", walkthrough_id: "walkthrough-1" },
      error: null,
    });
    fake.enqueue("annotations", "update", { data: null, error: null });

    const result = await deleteAnnotationAction({
      annotationId: "annotation-1",
    });

    expect(result).toEqual({ ok: true });
    const update = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "update",
    );
    expect(update?.filters).toContainEqual({
      method: "eq",
      column: "walkthrough_id",
      value: "walkthrough-1",
    });
    expect(update?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
  });
});
