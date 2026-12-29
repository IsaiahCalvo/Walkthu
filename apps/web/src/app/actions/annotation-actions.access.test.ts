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
  mutateSavedAnnotationsAction,
  updateAnnotationAction,
} from "./annotation-actions";

const WALKTHROUGH_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_WALKTHROUGH_ID = "22222222-2222-4222-8222-222222222222";
const FLOOR_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_FLOOR_ID = "44444444-4444-4444-8444-444444444444";
const ANNOTATION_ID = "55555555-5555-4555-8555-555555555555";
const CREATE_MUTATION_ID = "56565656-5656-4656-8656-565656565656";

type DbResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};

type Operation = {
  table: string;
  kind: "select" | "insert" | "update";
  payload?: unknown;
  selectedColumns?: string;
  filters: Array<{
    method: "eq" | "is";
    column: string;
    value: unknown;
  }>;
};

function createSupabaseFake() {
  const operations: Operation[] = [];
  const results = new Map<string, DbResult[]>();
  const rpcResults: DbResult[] = [];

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
    let selectedColumns: string | undefined;
    const filters: Operation["filters"] = [];
    let recorded = false;

    const record = () => {
      const resolvedKind = kind ?? "select";
      if (!recorded) {
        operations.push({
          table,
          kind: resolvedKind,
          payload,
          selectedColumns,
          filters: [...filters],
        });
        recorded = true;
      }
      return take(table, resolvedKind);
    };

    const builder: Record<string, unknown> = {};
    builder.select = vi.fn((columns: string) => {
      kind ??= "select";
      selectedColumns = columns;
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

  const rpc = vi.fn(
    async (...args: [string, Record<string, unknown>]): Promise<DbResult> => {
      void args;
      return rpcResults.shift() ?? { data: null, error: null };
    },
  );

  return {
    client: { from, rpc },
    enqueue,
    enqueueRpc: (...queued: DbResult[]) => rpcResults.push(...queued),
    operations,
    rpc,
  };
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
  annotationId: ANNOTATION_ID,
  mutationId: CREATE_MUTATION_ID,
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

function enqueueCreatedAnnotation(version: unknown = 1) {
  fake.enqueueRpc({
    data: {
      mutationId: CREATE_MUTATION_ID,
      annotations: [
        {
          id: ANNOTATION_ID,
          revision: version,
          deletedAt: null,
          stroke: {
            ...validStroke,
            geometry: { type: "centerline", segments: [validStroke.points] },
          },
          updatedAt: "2026-07-12T16:00:00.000Z",
        },
      ],
    },
    error: null,
  });
}

function enqueueAnnotationLookup() {
  fake.enqueue("annotations", "select", {
    data: { id: ANNOTATION_ID, walkthrough_id: WALKTHROUGH_ID, version: 1 },
    error: null,
  });
}

function enqueueMutation({ deleted = false }: { deleted?: boolean } = {}) {
  fake.rpc.mockImplementationOnce(
    async (_name: string, args: Record<string, unknown>) => ({
      data: {
        mutationId: args.p_mutation_id,
        annotations: [
          {
            id: ANNOTATION_ID,
            revision: 2,
            updatedAt: "2026-07-12T17:00:00.000Z",
            deletedAt: deleted ? "2026-07-12T17:00:00.000Z" : null,
            ...(deleted
              ? {}
              : {
                  stroke: {
                    ...validStroke,
                    geometry: {
                      type: "centerline",
                      segments: [validStroke.points],
                    },
                  },
                }),
          },
        ],
      },
      error: null,
    }),
  );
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
    ).resolves.toEqual({ ok: false, reason: "Plan not found." });
    await expect(
      createAnnotationAction({ ...createInput, annotationId: "bad" }),
    ).resolves.toEqual({ ok: false, reason: "Missing annotation id." });
    await expect(
      createAnnotationAction({ ...createInput, mutationId: "bad" }),
    ).resolves.toEqual({ ok: false, reason: "Invalid annotation mutation." });
    await expect(
      createAnnotationAction({ ...createInput, pageIndex: 2_147_483_648 }),
    ).resolves.toEqual({ ok: false, reason: "Invalid page index." });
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

  it("creates for an authorized organization member through the canonical RPC", async () => {
    mocks.requireUser.mockResolvedValue({
      id: organizationMemberAccess.actorId,
    });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueFloor();
    enqueueCreatedAnnotation();

    const result = await createAnnotationAction(createInput);

    expect(result).toMatchObject({
      ok: true,
      annotation: { revision: 1 },
    });
    expect(mocks.resolveWalkthroughAccess).toHaveBeenCalledWith({
      supabase: fake.client,
      walkthroughId: WALKTHROUGH_ID,
    });
    expect(fake.rpc).toHaveBeenCalledWith("mutate_saved_annotations", {
      p_walkthrough_id: WALKTHROUGH_ID,
      p_mutation_id: CREATE_MUTATION_ID,
      p_operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID,
          floorId: FLOOR_ID,
          pageIndex: 0,
          kind: "pen",
          stroke: {
            ...validStroke,
            geometry: { type: "centerline", segments: [validStroke.points] },
          },
        },
      ],
    });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("returns the authoritative personal-owner create result", async () => {
    enqueueFloor();
    enqueueCreatedAnnotation();

    const result = await createAnnotationAction(createInput);

    expect(result.ok).toBe(true);
    expect(result).toMatchObject({
      annotation: {
        id: ANNOTATION_ID,
        walkthroughId: WALKTHROUGH_ID,
        floorId: FLOOR_ID,
        revision: 1,
      },
    });
  });

  it.each([0, 2_147_483_648, 1.5, "1", null])(
    "rejects an invalid created annotation revision %s",
    async (version) => {
      enqueueFloor();
      enqueueCreatedAnnotation(version);

      await expect(createAnnotationAction(createInput)).resolves.toEqual({
        ok: false,
        reason: "Save failed.",
      });
    },
  );

  it("rejects a floor from another walkthrough before insert", async () => {
    enqueueFloor(OTHER_FLOOR_ID, OTHER_WALKTHROUGH_ID);

    const result = await createAnnotationAction({
      ...createInput,
      floorId: OTHER_FLOOR_ID,
    });

    expect(result).toEqual({ ok: false, reason: "Plan not found." });
    expect(
      fake.operations.some(
        (operation) =>
          operation.table === "annotations" && operation.kind === "insert",
      ),
    ).toBe(false);
  });

  it("rejects removed members before insert", async () => {
    mocks.requireUser.mockResolvedValue({
      id: organizationMemberAccess.actorId,
    });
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
    mocks.requireUser.mockResolvedValue({
      id: organizationMemberAccess.actorId,
    });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueAnnotationLookup();
    enqueueMutation();

    const result = await updateAnnotationAction({
      annotationId: ANNOTATION_ID,
      stroke: validStroke,
    });

    expect(result.ok).toBe(true);
    expect(fake.rpc).toHaveBeenCalledWith(
      "mutate_saved_annotations",
      expect.objectContaining({
        p_walkthrough_id: WALKTHROUGH_ID,
        p_operations: [
          expect.objectContaining({
            type: "update",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
          }),
        ],
      }),
    );
  });

  it("rejects removed members before update", async () => {
    mocks.requireUser.mockResolvedValue({
      id: organizationMemberAccess.actorId,
    });
    mocks.resolveWalkthroughAccess.mockResolvedValue(removedMemberAccess);
    enqueueAnnotationLookup();

    const result = await updateAnnotationAction({
      annotationId: ANNOTATION_ID,
      stroke: validStroke,
    });

    expect(result).toEqual({ ok: false, reason: "Annotation unavailable." });
    expect(fake.rpc).not.toHaveBeenCalled();
  });

  it("scopes collaborator deletes through the annotation's canonical parent", async () => {
    mocks.requireUser.mockResolvedValue({
      id: organizationMemberAccess.actorId,
    });
    mocks.resolveWalkthroughAccess.mockResolvedValue(organizationMemberAccess);
    enqueueAnnotationLookup();
    enqueueMutation({ deleted: true });

    const result = await deleteAnnotationAction({
      annotationId: ANNOTATION_ID,
    });

    expect(result).toEqual({ ok: true });
    expect(fake.rpc).toHaveBeenCalledWith(
      "mutate_saved_annotations",
      expect.objectContaining({
        p_walkthrough_id: WALKTHROUGH_ID,
        p_operations: [
          {
            type: "delete",
            annotationId: ANNOTATION_ID,
            expectedRevision: 1,
          },
        ],
      }),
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
    fake.enqueueRpc({ data: null, error: { message: "gone", code: "P0002" } });

    const result = await deleteAnnotationAction({
      annotationId: ANNOTATION_ID,
    });

    expect(result).toEqual({ ok: false, reason: "Annotation unavailable." });
  });

  it("calls a mark someone else deleted first changed, not a lost right to edit", async () => {
    enqueueAnnotationLookup();
    fake.enqueueRpc({ data: null, error: { message: "annotation unavailable", code: "P0002" } });

    const result = await deleteAnnotationAction({ annotationId: ANNOTATION_ID });

    expect(result).toEqual({ ok: false, reason: "Annotation changed. Someone else deleted it." });
  });

  it("sends one canonical expected-revision batch and returns authoritative rows", async () => {
    const mutationId = "77777777-7777-4777-8777-777777777777";
    fake.rpc.mockImplementationOnce(
      async (_name: string, args: Record<string, unknown>) => ({
        data: {
          mutationId: args.p_mutation_id,
          annotations: [
            {
              id: ANNOTATION_ID,
              revision: 2,
              updatedAt: "2026-07-12T18:00:00.000Z",
              deletedAt: null,
              stroke: {
                ...validStroke,
                geometry: {
                  type: "centerline",
                  segments: [validStroke.points],
                },
              },
            },
          ],
        },
        error: null,
      }),
    );

    const result = await mutateSavedAnnotationsAction({
      walkthroughId: WALKTHROUGH_ID,
      mutationId,
      operations: [
        {
          type: "update",
          annotationId: ANNOTATION_ID,
          expectedRevision: 1,
          stroke: validStroke,
        },
      ],
    });

    expect(result).toMatchObject({
      ok: true,
      mutationId,
      annotations: [{ id: ANNOTATION_ID, revision: 2 }],
    });
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    expect(fake.rpc.mock.calls[0]?.[1]).toMatchObject({
      p_walkthrough_id: WALKTHROUGH_ID,
      p_mutation_id: mutationId,
      p_operations: [
        {
          stroke: {
            points: validStroke.points,
            geometry: { type: "centerline", segments: [validStroke.points] },
          },
        },
      ],
    });
  });

  it("maps create and restore through one atomic RPC in request order", async () => {
    const restoredId = "67676767-6767-4767-8767-676767676767";
    fake.rpc.mockImplementationOnce(
      async (_name: string, args: Record<string, unknown>) => ({
        data: {
          mutationId: args.p_mutation_id,
          annotations: [
            {
              id: ANNOTATION_ID,
              revision: 1,
              updatedAt: "2026-07-14T18:00:00.000Z",
              deletedAt: null,
              stroke: {
                ...validStroke,
                geometry: {
                  type: "centerline",
                  segments: [validStroke.points],
                },
              },
            },
            {
              id: restoredId,
              revision: 4,
              updatedAt: "2026-07-14T18:00:00.000Z",
              deletedAt: null,
              stroke: {
                ...validStroke,
                geometry: {
                  type: "centerline",
                  segments: [validStroke.points],
                },
              },
            },
          ],
        },
        error: null,
      }),
    );
    const result = await mutateSavedAnnotationsAction({
      walkthroughId: WALKTHROUGH_ID.toUpperCase(),
      mutationId: CREATE_MUTATION_ID.toUpperCase(),
      operations: [
        {
          type: "create",
          annotationId: ANNOTATION_ID.toUpperCase(),
          floorId: FLOOR_ID.toUpperCase(),
          pageIndex: 0,
          kind: "pen",
          stroke: validStroke,
        },
        {
          type: "restore",
          annotationId: restoredId.toUpperCase(),
          expectedRevision: 3,
        },
      ],
    });
    expect(result).toMatchObject({
      ok: true,
      annotations: [
        { id: ANNOTATION_ID, revision: 1 },
        { id: restoredId, revision: 4 },
      ],
    });
    expect(fake.rpc).toHaveBeenCalledTimes(1);
    expect(fake.rpc).toHaveBeenCalledWith(
      "mutate_saved_annotations",
      expect.objectContaining({
        p_walkthrough_id: WALKTHROUGH_ID,
        p_mutation_id: CREATE_MUTATION_ID,
        p_operations: [
          expect.objectContaining({
            annotationId: ANNOTATION_ID,
            floorId: FLOOR_ID,
          }),
          expect.objectContaining({ annotationId: restoredId }),
        ],
      }),
    );
  });

  it("fails batch conflicts closed without leaking database details", async () => {
    fake.enqueueRpc({
      data: null,
      error: { code: "40001", message: "raw provider table detail" },
    });

    const result = await mutateSavedAnnotationsAction({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: "88888888-8888-4888-8888-888888888888",
      operations: [
        { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
      ],
    });

    expect(result).toEqual({
      ok: false,
      reason: "Annotation changed. Refresh and try again.",
    });
    expect(JSON.stringify(result)).not.toContain("provider");
  });

  it("maps a thrown RPC transport failure to a safe result", async () => {
    fake.rpc.mockRejectedValueOnce(
      new Error("provider host and socket details"),
    );

    const result = await mutateSavedAnnotationsAction({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: "99999999-9999-4999-8999-999999999999",
      operations: [
        { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
      ],
    });

    expect(result).toEqual({ ok: false, reason: "Save failed." });
    expect(JSON.stringify(result)).not.toContain("provider");
  });

  it("maps Postgres statement timeout 57014 to a clear retryable timeout message (#423)", async () => {
    fake.enqueueRpc({
      data: null,
      error: { code: "57014", message: "canceling statement due to statement timeout" },
    });

    const result = await mutateSavedAnnotationsAction({
      walkthroughId: WALKTHROUGH_ID,
      mutationId: "88888888-8888-4888-8888-888888888889",
      operations: [
        { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
      ],
    });

    expect(result).toEqual({
      ok: false,
      reason: "Save timed out. Try again.",
    });
  });

  it("times out a stalled mutate_saved_annotations RPC instead of hanging for minutes (#424)", async () => {
    vi.useFakeTimers();
    try {
      fake.rpc.mockReturnValueOnce(new Promise(() => {}));
      const pending = mutateSavedAnnotationsAction({
        walkthroughId: WALKTHROUGH_ID,
        mutationId: "99999999-9999-4999-8999-999999999998",
        operations: [
          { type: "delete", annotationId: ANNOTATION_ID, expectedRevision: 1 },
        ],
      });
      await vi.advanceTimersByTimeAsync(18_000);
      expect(await pending).toEqual({
        ok: false,
        reason: "Save timed out. Try again.",
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
