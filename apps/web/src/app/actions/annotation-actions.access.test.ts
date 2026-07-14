import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  requireUser: vi.fn(),
  resolveWalkthroughAccess: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({
  requireUser: mocks.requireUser,
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("@/lib/walkthrough-access", () => ({
  resolveWalkthroughAccess: mocks.resolveWalkthroughAccess,
}));

import {
  createAnnotationAction,
  deleteAnnotationAction,
  updateAnnotationAction,
} from "./annotation-actions";

const WALKTHROUGH_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_WALKTHROUGH_ID = "22222222-2222-4222-8222-222222222222";
const FLOOR_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_FLOOR_ID = "44444444-4444-4444-8444-444444444444";
const ANNOTATION_ID = "55555555-5555-4555-8555-555555555555";

type DbResult = {
  data: unknown;
  error: { message: string } | null;
};

type Operation = {
  table: string;
  kind: "select" | "insert" | "update";
  payload?: unknown;
  filters: Array<{
    method: "eq" | "is";
    column: string;
    value: unknown;
  }>;
};

function createSupabaseFake() {
  const operations: Operation[] = [];
  const results = new Map<string, DbResult[]>();

  function enqueue(
    table: string,
    kind: Operation["kind"],
    ...queued: DbResult[]
  ) {
    const key = `${table}:${kind}`;
    results.set(key, [...(results.get(key) ?? []), ...queued]);
  }

  function take(table: string, kind: Operation["kind"]): DbResult {
    return (
      results.get(`${table}:${kind}`)?.shift() ?? {
        data: null,
        error: null,
      }
    );
  }

  const from = vi.fn((table: string) => {
    let kind: Operation["kind"] | null = null;
    let payload: unknown;
    const filters: Operation["filters"] = [];
    let recorded = false;

    const record = () => {
      const resolvedKind = kind ?? "select";
      if (!recorded) {
        operations.push({
          table,
          kind: resolvedKind,
          payload,
          filters: [...filters],
        });
        recorded = true;
      }
      return take(table, resolvedKind);
    };

    const builder: Record<string, unknown> = {};
    builder.select = vi.fn(() => {
      kind ??= "select";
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
    builder.eq = vi.fn((column: string, value: unknown) => {
      filters.push({ method: "eq", column, value });
      return builder;
    });
    builder.is = vi.fn((column: string, value: unknown) => {
      filters.push({ method: "is", column, value });
      return builder;
    });
    builder.single = vi.fn(async () => record());
    builder.maybeSingle = vi.fn(async () => record());
    builder.then = (
      resolve: (value: DbResult) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(record()).then(resolve, reject);

    return builder;
  });

  return { client: { from }, enqueue, operations };
}

const personalOwnerAccess = {
  walkthroughId: WALKTHROUGH_ID,
  ownerId: "personal-owner",
  organizationId: null,
  actorId: "personal-owner",
  actorRole: "owner" as const,
  canRead: true,
  canWrite: true,
  canManage: true,
};

const organizationMemberAccess = {
  walkthroughId: WALKTHROUGH_ID,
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
  canManage: false,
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

const createInput = {
  walkthroughId: WALKTHROUGH_ID,
  floorId: FLOOR_ID,
  pageIndex: 0,
  kind: "pen" as const,
  stroke: validStroke,
};

let fake: ReturnType<typeof createSupabaseFake>;

function enqueueFloor(floorId = FLOOR_ID, walkthroughId = WALKTHROUGH_ID) {
  fake.enqueue("floors", "select", {
    data: { id: floorId, walkthrough_id: walkthroughId },
    error: null,
  });
}

function enqueueCreatedAnnotation() {
  fake.enqueue("annotations", "insert", {
    data: {
      id: ANNOTATION_ID,
      walkthrough_id: WALKTHROUGH_ID,
      floor_id: FLOOR_ID,
      page_index: 0,
      kind: "pen",
      stroke: validStroke,
      updated_at: "2026-07-12T16:00:00.000Z",
    },
    error: null,
  });
}

function enqueueAnnotationLookup() {
  fake.enqueue("annotations", "select", {
    data: { id: ANNOTATION_ID, walkthrough_id: WALKTHROUGH_ID },
    error: null,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  fake = createSupabaseFake();
  mocks.createClient.mockResolvedValue(fake.client);
  mocks.requireUser.mockResolvedValue({ id: personalOwnerAccess.actorId });
  mocks.resolveWalkthroughAccess.mockResolvedValue(personalOwnerAccess);
});

describe("annotation action walkthrough authorization", () => {
  it("rejects malformed direct action payloads before database access", async () => {
    await expect(createAnnotationAction(null as never)).resolves.toEqual({
      ok: false,
      reason: "Missing walkthrough.",
    });
    await expect(
      createAnnotationAction({
        ...createInput,
        walkthroughId: "not-a-uuid",
      }),
    ).resolves.toEqual({ ok: false, reason: "Missing walkthrough." });
    await expect(
      createAnnotationAction({
        ...createInput,
        floorId: "not-a-uuid",
      }),
    ).resolves.toEqual({ ok: false, reason: "Floor not found." });
    await expect(updateAnnotationAction(null as never)).resolves.toEqual({
      ok: false,
      reason: "Missing annotation id.",
    });
    await expect(
      updateAnnotationAction({
        annotationId: "not-a-uuid",
        stroke: validStroke,
      }),
    ).resolves.toEqual({ ok: false, reason: "Missing annotation id." });
    await expect(deleteAnnotationAction(null as never)).resolves.toEqual({
      ok: false,
      reason: "Missing annotation id.",
    });
    await expect(
      deleteAnnotationAction({ annotationId: "not-a-uuid" }),
    ).resolves.toEqual({ ok: false, reason: "Missing annotation id." });

    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.resolveWalkthroughAccess).not.toHaveBeenCalled();
  });

  it("creates an organization-member annotation with canonical actor and tenant attribution", async () => {
    mocks.requireUser.mockResolvedValue({ id: organizationMemberAccess.actorId });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    enqueueCreatedAnnotation();

    const result = await createAnnotationAction(createInput);

    expect(result.ok).toBe(true);
    expect(mocks.resolveWalkthroughAccess).toHaveBeenCalledWith({
      supabase: fake.client,
      walkthroughId: WALKTHROUGH_ID,
    });
    const insert = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "insert",
    );
    expect(insert?.payload).toEqual(
      expect.objectContaining({
        owner_id: "organization-member",
        organization_id: "organization-1",
        walkthrough_id: WALKTHROUGH_ID,
      }),
    );
  });

  it("uses canonical personal-owner attribution", async () => {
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

  it("rejects a floor from another walkthrough before insert", async () => {
    enqueueFloor(OTHER_FLOOR_ID, OTHER_WALKTHROUGH_ID);

    const result = await createAnnotationAction({
      ...createInput,
      floorId: OTHER_FLOOR_ID,
    });

    expect(result).toEqual({ ok: false, reason: "Floor not found." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("rejects removed members before insert", async () => {
    mocks.requireUser.mockResolvedValue({ id: organizationMemberAccess.actorId });
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(fake.operations).toHaveLength(0);
  });

  it("rejects deleted or missing parents before insert", async () => {
    mocks.resolveWalkthroughAccess.mockResolvedValue(null);

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(fake.operations).toHaveLength(0);
  });

  it("fails closed without leaking resolver details", async () => {
    mocks.resolveWalkthroughAccess.mockRejectedValue(
      new Error("provider host and table details"),
    );

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(JSON.stringify(result)).not.toContain("provider");
    expect(fake.operations).toHaveLength(0);
  });

  it("rejects access resolved for a different actor", async () => {
    mocks.requireUser.mockResolvedValue({ id: "different-actor" });

    const result = await createAnnotationAction(createInput);

    expect(result).toEqual({
      ok: false,
      reason: "Walkthrough unavailable.",
    });
    expect(fake.operations).toHaveLength(0);
  });

  it("scopes collaborator updates through the annotation's canonical parent", async () => {
    mocks.requireUser.mockResolvedValue({ id: organizationMemberAccess.actorId });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueAnnotationLookup();
    fake.enqueue("annotations", "update", {
      data: { updated_at: "2026-07-12T17:00:00.000Z" },
      error: null,
    });

    const result = await updateAnnotationAction({
      annotationId: ANNOTATION_ID,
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
      value: WALKTHROUGH_ID,
    });
    expect(update?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
  });

  it("rejects removed members before update", async () => {
    mocks.requireUser.mockResolvedValue({ id: organizationMemberAccess.actorId });
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);
    enqueueAnnotationLookup();

    const result = await updateAnnotationAction({
      annotationId: ANNOTATION_ID,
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

  it("scopes collaborator deletes through the annotation's canonical parent", async () => {
    mocks.requireUser.mockResolvedValue({ id: organizationMemberAccess.actorId });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueAnnotationLookup();
    fake.enqueue("annotations", "update", {
      data: { id: ANNOTATION_ID },
      error: null,
    });

    const result = await deleteAnnotationAction({
      annotationId: ANNOTATION_ID,
    });

    expect(result).toEqual({ ok: true });
    const update = fake.operations.find(
      (operation) =>
        operation.table === "annotations" && operation.kind === "update",
    );
    expect(update?.filters).toContainEqual({
      method: "eq",
      column: "walkthrough_id",
      value: WALKTHROUGH_ID,
    });
    expect(update?.filters).not.toContainEqual(
      expect.objectContaining({ column: "owner_id" }),
    );
  });

  it("rejects missing annotations before delete", async () => {
    fake.enqueue("annotations", "select", { data: null, error: null });

    const result = await deleteAnnotationAction({
      annotationId: "66666666-6666-4666-8666-666666666666",
    });

    expect(result).toEqual({ ok: false, reason: "Annotation unavailable." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "update",
      ),
    ).toBe(false);
  });

  it("fails closed when a concurrent delete leaves no row to tombstone", async () => {
    enqueueAnnotationLookup();
    fake.enqueue("annotations", "update", { data: null, error: null });

    const result = await deleteAnnotationAction({
      annotationId: ANNOTATION_ID,
    });

    expect(result).toEqual({ ok: false, reason: "Annotation unavailable." });
  });
});
