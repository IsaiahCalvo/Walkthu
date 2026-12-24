import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

type DbRow = Record<string, unknown> & { id: string };

type TestDb = {
  templates: DbRow[];
  node_types: DbRow[];
  template_share_invites: DbRow[];
};

const mockState = vi.hoisted(() => ({
  user: {
    id: "user-1",
    email: "owner@example.com",
    accountPlan: "developer",
    billingPlanId: "developer",
  },
  db: {
    templates: [] as DbRow[],
    node_types: [] as DbRow[],
    template_share_invites: [] as DbRow[],
  },
  storageCopies: [] as Array<{ source: string; destination: string }>,
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => mockState.user),
  getCurrentUser: vi.fn(async () => mockState.user),
}));

function matches(row: DbRow, filters: Array<(row: DbRow) => boolean>) {
  return filters.every((filter) => filter(row));
}

function tableRows(table: keyof TestDb) {
  return mockState.db[table];
}

function createQuery(table: keyof TestDb) {
  let operation: "select" | "insert" | "update" = "select";
  let payload: DbRow | DbRow[] | null = null;
  let selectedOptions: { count?: "exact"; head?: boolean } | undefined;
  const filters: Array<(row: DbRow) => boolean> = [];
  const orderings: Array<{ column: string; ascending: boolean }> = [];
  let limitCount: number | null = null;

  const execute = async () => {
    const rows = tableRows(table);
    if (operation === "insert") {
      const inserted = (Array.isArray(payload) ? payload : [payload]).filter(
        Boolean,
      ) as DbRow[];
      const created = inserted.map((row, index) => ({
        ...row,
        id: row.id ?? `${table}-${rows.length + index + 1}`,
      })) as DbRow[];
      rows.push(...created);
      return { data: Array.isArray(payload) ? created : created[0], error: null };
    }
    let matched = rows.filter((row) => matches(row, filters));
    if (orderings.length > 0) {
      matched = [...matched].sort((left, right) => {
        for (const ordering of orderings) {
          const leftValue = left[ordering.column];
          const rightValue = right[ordering.column];
          if (leftValue === rightValue) continue;
          const direction = ordering.ascending ? 1 : -1;
          if (leftValue == null) return -direction;
          if (rightValue == null) return direction;
          if (typeof leftValue === "number" && typeof rightValue === "number") {
            return leftValue < rightValue ? -direction : direction;
          }
          return String(leftValue) < String(rightValue) ? -direction : direction;
        }
        return 0;
      });
    }
    if (limitCount !== null) matched = matched.slice(0, limitCount);
    if (operation === "update") {
      for (const row of matched) Object.assign(row, payload);
      return { data: matched, error: null };
    }
    if (selectedOptions?.head) {
      return { data: null, count: matched.length, error: null };
    }
    return { data: matched, error: null };
  };

  const query = {
    select: vi.fn((_columns?: string, options?: { count?: "exact"; head?: boolean }) => {
      selectedOptions = options;
      return query;
    }),
    insert: vi.fn((nextPayload: DbRow | DbRow[]) => {
      operation = "insert";
      payload = nextPayload;
      return query;
    }),
    update: vi.fn((nextPayload: DbRow) => {
      operation = "update";
      payload = nextPayload;
      return query;
    }),
    eq: vi.fn((column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    }),
    in: vi.fn((column: string, values: unknown[]) => {
      filters.push((row) => values.includes(row[column]));
      return query;
    }),
    gte: vi.fn((column: string, value: string) => {
      filters.push((row) => typeof row[column] === "string" && (row[column] as string) >= value);
      return query;
    }),
    is: vi.fn((column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    }),
    order: vi.fn((column: string, options?: { ascending?: boolean }) => {
      orderings.push({ column, ascending: options?.ascending !== false });
      return query;
    }),
    limit: vi.fn((count: number) => {
      limitCount = count;
      return query;
    }),
    maybeSingle: vi.fn(async () => {
      const result = await execute();
      return {
        data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
        error: result.error,
      };
    }),
    single: vi.fn(async () => {
      const result = await execute();
      return {
        data: Array.isArray(result.data) ? result.data[0] ?? null : result.data,
        error: result.error,
      };
    }),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      execute().then(resolve, reject),
  };
  return query;
}

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: keyof TestDb) => createQuery(table),
    storage: {
      from: () => ({
        copy: async (source: string, destination: string) => {
          mockState.storageCopies.push({ source, destination });
          return { data: { path: destination }, error: null };
        },
      }),
    },
  })),
}));

import {
  acceptTemplateLibraryShareAction,
  copyTemplateNodeTypesAction,
  createTemplateAction,
  createTemplateNodeTypeAction,
  deleteTemplateNodeTypesAction,
  deleteTemplatesAction,
  duplicateTemplateNodeTypesAction,
  duplicateTemplatesAction,
  listTemplateLibrarySharesAction,
  moveTemplateNodeTypesAction,
  shareTemplateLibraryItemAction,
  updateTemplateAction,
  updateTemplateNodeTypeAction,
} from "./template-actions";
import {
  deleteTemplateForeverAction,
  listArchivedTemplatesAction,
  restoreTemplateCategoriesAction,
  restoreTemplatesAction,
} from "./template-archive-actions";

function seedTemplateLibrary() {
  mockState.db.templates.push(
    {
      id: "template-1",
      owner_id: "user-1",
      organization_id: null,
      name: "Survey kit",
      description: "Starter kit",
      deleted_at: null,
    },
    {
      id: "template-2",
      owner_id: "user-1",
      organization_id: null,
      name: "Punch kit",
      description: null,
      deleted_at: null,
    },
  );
  mockState.db.node_types.push(
    {
      id: "type-1",
      owner_id: "user-1",
      organization_id: null,
      template_id: "template-1",
      walkthrough_id: null,
      client_id: "client-type-1",
      version: 1,
      name: "Door",
      color: "#111111",
      fill_color: "#ffffff",
      text_color: "#000000",
      glyph: "D",
      icon_storage_path: "user-1/templates/node-types/type-1/icon.png",
      icon_mode: "inset",
      icon_offset_x: 0,
      icon_offset_y: 0,
      icon_scale: 1,
      sort_order: 0,
      deleted_at: null,
    },
    {
      id: "type-2",
      owner_id: "user-1",
      organization_id: null,
      template_id: "template-1",
      walkthrough_id: null,
      client_id: "client-type-2",
      version: 1,
      name: "Window",
      color: "#222222",
      fill_color: "#eeeeee",
      text_color: null,
      glyph: "W",
      icon_storage_path: null,
      icon_mode: "inset",
      icon_offset_x: 0,
      icon_offset_y: 0,
      icon_scale: 1,
      sort_order: 1,
      deleted_at: null,
    },
  );
}

describe("template library server actions", () => {
  beforeEach(() => {
    mockState.user = {
      id: "user-1",
      email: "owner@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    };
    mockState.db.templates = [];
    mockState.db.node_types = [];
    mockState.db.template_share_invites = [];
    mockState.storageCopies = [];
    seedTemplateLibrary();
  });

  it("duplicates templates with their categories as new owner-owned rows", async () => {
    const result = await duplicateTemplatesAction(["template-1"]);

    expect(result).toEqual({ ok: true, duplicated: 1 });
    const copiedTemplate = mockState.db.templates.find(
      (row) => row.id !== "template-1" && row.name === "Survey kit copy",
    );
    expect(copiedTemplate).toMatchObject({
      owner_id: "user-1",
      description: "Starter kit",
      deleted_at: null,
    });
    const copiedTypes = mockState.db.node_types.filter(
      (row) => row.template_id === copiedTemplate?.id,
    );
    expect(copiedTypes).toHaveLength(2);
    expect(copiedTypes[0]).toMatchObject({
      owner_id: "user-1",
      name: "Door",
      color: "#111111",
      icon_storage_path: "user-1/templates/node-types/type-1/icon.png",
    });
    expect(copiedTypes[0]?.client_id).not.toBe("client-type-1");
  });

  it("duplicates a Company template someone else owns into the person's own copy (KAL-933)", async () => {
    mockState.db.templates.push({
      id: "template-company",
      owner_id: "user-2",
      organization_id: "org-1",
      name: "Company kit",
      description: null,
      deleted_at: null,
    });
    mockState.db.node_types.push({
      id: "type-company",
      owner_id: "user-2",
      organization_id: "org-1",
      template_id: "template-company",
      walkthrough_id: null,
      client_id: "client-type-company",
      version: 1,
      name: "Reader",
      color: "#222222",
      fill_color: "#ffffff",
      text_color: null,
      glyph: "R",
      icon_storage_path: "user-2/templates/node-types/type-company/icon.png",
      icon_mode: null,
      icon_offset_x: null,
      icon_offset_y: null,
      icon_scale: null,
      sort_order: 0,
      deleted_at: null,
    });

    const result = await duplicateTemplatesAction(["template-company"]);

    expect(result).toEqual({ ok: true, duplicated: 1 });
    const copy = mockState.db.templates.find((row) => row.name === "Company kit copy");
    // The copy is the person's own, kept to themselves.
    expect(copy).toMatchObject({ owner_id: "user-1", organization_id: null });
    const copiedTypes = mockState.db.node_types.filter((row) => row.template_id === copy?.id);
    expect(copiedTypes).toHaveLength(1);
    expect(copiedTypes[0]).toMatchObject({ owner_id: "user-1", name: "Reader", organization_id: null });
    // The icon file is copied into the person's own folder.
    expect(copiedTypes[0]?.icon_storage_path).toMatch(/^user-1\/templates\/node-types\//);
    expect(mockState.storageCopies).toContainEqual(
      expect.objectContaining({ source: "user-2/templates/node-types/type-company/icon.png" }),
    );
    // The original is untouched.
    expect(mockState.db.templates.find((row) => row.id === "template-company")).toMatchObject({
      owner_id: "user-2",
      deleted_at: null,
    });
  });

  it("moves templates to Archive with their Categories still on them (KAL-1001)", async () => {
    const result = await deleteTemplatesAction(["template-1"]);

    expect(result).toEqual({ ok: true, deleted: 1, deletedIds: ["template-1"] });
    expect(mockState.db.templates.find((row) => row.id === "template-1")?.deleted_at)
      .toEqual(expect.any(String));
    expect(mockState.db.node_types.filter((row) => row.id === "type-1" || row.id === "type-2"))
      .toEqual([
        expect.objectContaining({ id: "type-1", template_id: "template-1", deleted_at: null }),
        expect.objectContaining({ id: "type-2", template_id: "template-1", deleted_at: null }),
      ]);
  });

  it("lists, restores and deletes forever from Archive without losing a Category (KAL-1001)", async () => {
    await deleteTemplatesAction(["template-1"]);
    const listed = await listArchivedTemplatesAction();
    expect(listed.map(({ id }) => id)).toEqual(["template-1"]);
    expect(listed[0]!.categories.length).toBeGreaterThan(0);
    // Another account's template never comes back through one's own Archive.
    expect((await restoreTemplatesAction(["someone-elses"])).ok).toBe(false);

    expect(await restoreTemplatesAction(["template-1"])).toEqual({ ok: true });
    expect(mockState.db.templates.find((row) => row.id === "template-1")?.deleted_at).toBeNull();
    expect(await listArchivedTemplatesAction()).toEqual([]);

    await deleteTemplatesAction(["template-1"]);
    expect(await deleteTemplateForeverAction("template-1")).toEqual({ ok: true });
    expect(await listArchivedTemplatesAction()).toEqual([]);
    // The rows stay, so Nodes already placed keep their look.
    expect(mockState.db.templates.some((row) => row.id === "template-1")).toBe(true);
    expect(mockState.db.node_types.find((row) => row.id === "type-1")).toMatchObject({ template_id: null, deleted_at: null });
  });

  it("puts a deleted Category back in its template (Undo)", async () => {
    await deleteTemplateNodeTypesAction(["type-1"]);
    expect(await restoreTemplateCategoriesAction({ templateId: "template-1", ids: ["type-1"] })).toEqual({ ok: true });
    expect(mockState.db.node_types.find((row) => row.id === "type-1")?.template_id).toBe("template-1");
  });

  it("duplicates, copies, moves, and deletes categories without template move/copy semantics", async () => {
    expect(await duplicateTemplateNodeTypesAction(["type-1"])).toEqual({
      ok: true,
      duplicated: 1,
    });
    expect(
      mockState.db.node_types.filter(
        (row) => row.template_id === "template-1" && row.name === "Door copy",
      ),
    ).toHaveLength(1);

    expect(
      await copyTemplateNodeTypesAction({
        nodeTypeIds: ["type-1"],
        destinationTemplateId: "template-2",
      }),
    ).toEqual({ ok: true, copied: 1 });
    expect(
      mockState.db.node_types.filter(
        (row) => row.template_id === "template-2" && row.name === "Door",
      ),
    ).toHaveLength(1);

    expect(
      await moveTemplateNodeTypesAction({
        nodeTypeIds: ["type-2"],
        destinationTemplateId: "template-2",
      }),
    ).toEqual({ ok: true, moved: 1 });
    expect(mockState.db.node_types.find((row) => row.id === "type-2")?.template_id)
      .toBe("template-2");

    expect(await deleteTemplateNodeTypesAction(["type-1"])).toEqual({
      ok: true,
      deleted: 1,
    });
    expect(mockState.db.node_types.find((row) => row.id === "type-1")).toMatchObject({
      template_id: null,
      deleted_at: null,
    });
  });

  it("refuses a second pending share of the same item to the same person", async () => {
    const first = await shareTemplateLibraryItemAction({
      kind: "template",
      templateId: "template-1",
      recipientEmail: "friend@example.com",
    });
    expect(first.ok).toBe(true);

    const second = await shareTemplateLibraryItemAction({
      kind: "template",
      templateId: "template-1",
      recipientEmail: " Friend@Example.com ",
    });
    expect(second).toEqual({
      ok: false,
      reason: "friend@example.com already has this waiting under Shared with me.",
    });
    expect(mockState.db.template_share_invites).toHaveLength(1);

    // Once they answer it, a new share goes through again.
    mockState.db.template_share_invites[0].status = "accepted";
    const third = await shareTemplateLibraryItemAction({
      kind: "template",
      templateId: "template-1",
      recipientEmail: "friend@example.com",
    });
    expect(third.ok).toBe(true);
    expect(mockState.db.template_share_invites).toHaveLength(2);
  });

  it("uses the walk share's words for a bad address and for your own", async () => {
    expect(await shareTemplateLibraryItemAction({
      kind: "template", templateId: "template-1", recipientEmail: "nope",
    })).toEqual({ ok: false, reason: "Enter a full email address, like name@example.com." });
    expect(await shareTemplateLibraryItemAction({
      kind: "template", templateId: "template-1", recipientEmail: "",
    })).toEqual({ ok: false, reason: "Enter a full email address, like name@example.com." });
    expect(await shareTemplateLibraryItemAction({
      kind: "template", templateId: "template-1", recipientEmail: "owner@example.com",
    })).toEqual({ ok: false, reason: "That's your own email. You already have this." });
  });

  it("creates share invites as snapshots instead of live recipient access", async () => {
    const result = await shareTemplateLibraryItemAction({
      kind: "template",
      templateId: "template-1",
      recipientEmail: "friend@example.com",
    });

    expect(result).toEqual({ ok: true, shareId: expect.any(String) });
    expect(mockState.db.templates.filter((row) => row.owner_id === "friend-1"))
      .toHaveLength(0);
    expect(mockState.db.template_share_invites).toEqual([
      expect.objectContaining({
        sender_id: "user-1",
        sender_email: "owner@example.com",
        recipient_email: "friend@example.com",
        kind: "template",
        source_template_id: "template-1",
        status: "pending",
        payload: expect.objectContaining({
          template: expect.objectContaining({ name: "Survey kit" }),
          nodeTypes: expect.arrayContaining([
            expect.objectContaining({
              name: "Door",
              icon_storage_path: "user-1/templates/node-types/type-1/icon.png",
            }),
          ]),
        }),
      }),
    ]);
  });

  it("accepts shared templates into independent recipient-owned copies", async () => {
    const share = await shareTemplateLibraryItemAction({
      kind: "template",
      templateId: "template-1",
      recipientEmail: "friend@example.com",
    });
    expect(share.ok).toBe(true);
    if (!share.ok) return;

    mockState.user = {
      id: "friend-1",
      email: "friend@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    };

    const result = await acceptTemplateLibraryShareAction({ shareId: share.shareId });

    expect(result).toEqual({
      ok: true,
      templateId: expect.any(String),
      nodeTypeId: null,
    });
    const recipientTemplate = mockState.db.templates.find(
      (row) => row.id === (result.ok ? result.templateId : ""),
    );
    expect(recipientTemplate).toMatchObject({
      owner_id: "friend-1",
      name: "Survey kit",
      deleted_at: null,
    });
    const recipientTypes = mockState.db.node_types.filter(
      (row) => row.template_id === recipientTemplate?.id,
    );
    expect(recipientTypes).toHaveLength(2);
    expect(recipientTypes[0]).toMatchObject({
      owner_id: "friend-1",
      name: "Door",
      icon_storage_path: expect.stringMatching(
        /^friend-1\/templates\/node-types\/.+\/icon\.png$/,
      ),
    });
    expect(mockState.storageCopies).toEqual([
      {
        source: "user-1/templates/node-types/type-1/icon.png",
        destination: recipientTypes[0]?.icon_storage_path,
      },
    ]);
    expect(mockState.db.template_share_invites[0]).toMatchObject({
      status: "accepted",
      accepted_by: "friend-1",
      accepted_at: expect.any(String),
    });
    expect(mockState.db.templates.find((row) => row.id === "template-1")).toMatchObject({
      owner_id: "user-1",
      name: "Survey kit",
    });
  });

  it("lists pending inbound shares for the recipient", async () => {
    const share = await shareTemplateLibraryItemAction({
      kind: "category",
      nodeTypeId: "type-1",
      recipientEmail: "friend@example.com",
    });
    expect(share.ok).toBe(true);
    mockState.user = {
      id: "friend-1",
      email: "friend@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    };

    const result = await listTemplateLibrarySharesAction();

    expect(result).toEqual({
      ok: true,
      shares: [
        expect.objectContaining({
          id: share.ok ? share.shareId : "",
          kind: "category",
          senderEmail: "owner@example.com",
          title: "Door",
        }),
      ],
    });
  });

  it("accepts shared categories into a recipient destination template", async () => {
    const share = await shareTemplateLibraryItemAction({
      kind: "category",
      nodeTypeId: "type-1",
      recipientEmail: "friend@example.com",
    });
    expect(share.ok).toBe(true);
    if (!share.ok) return;

    mockState.user = {
      id: "friend-1",
      email: "friend@example.com",
      accountPlan: "developer",
      billingPlanId: "developer",
    };
    mockState.db.templates.push({
      id: "friend-template",
      owner_id: "friend-1",
      organization_id: null,
      name: "Friend kit",
      description: null,
      deleted_at: null,
    });

    const result = await acceptTemplateLibraryShareAction({
      shareId: share.shareId,
      destinationTemplateId: "friend-template",
    });

    expect(result).toEqual({
      ok: true,
      templateId: "friend-template",
      nodeTypeId: expect.any(String),
    });
    const copiedCategory = mockState.db.node_types.find(
      (row) => row.id === (result.ok ? result.nodeTypeId : ""),
    );
    expect(copiedCategory).toMatchObject({
      owner_id: "friend-1",
      template_id: "friend-template",
      name: "Door",
      icon_storage_path: expect.stringMatching(
        /^friend-1\/templates\/node-types\/.+\/icon\.png$/,
      ),
    });
  });

  it("rejects template names over 80 chars on create and update (#523)", async () => {
    const longName = "N".repeat(200);
    await expect(createTemplateAction({ name: longName })).resolves.toEqual({
      ok: false,
      reason: "Template name is too long (max 80 chars).",
    });
    await expect(
      updateTemplateAction({ templateId: "template-1", name: longName }),
    ).resolves.toEqual({
      ok: false,
      reason: "Template name is too long (max 80 chars).",
    });
  });

  it("rejects duplicate category names within the same template on create and rename (#524)", async () => {
    await expect(
      createTemplateNodeTypeAction({
        templateId: "template-1",
        name: "  door  ",
      }),
    ).resolves.toEqual({
      ok: false,
      reason: 'A category named "door" already exists in this template.',
    });

    await expect(
      updateTemplateNodeTypeAction({
        nodeTypeId: "type-2",
        name: "DOOR",
      }),
    ).resolves.toEqual({
      ok: false,
      reason: 'A category named "DOOR" already exists in this template.',
    });

    // Same name in a different template is allowed.
    await expect(
      createTemplateNodeTypeAction({
        templateId: "template-2",
        name: "Door",
      }),
    ).resolves.toEqual({
      ok: true,
      nodeTypeId: expect.any(String),
    });

    // Changing casing of the same category is allowed.
    await expect(
      updateTemplateNodeTypeAction({
        nodeTypeId: "type-1",
        name: "door",
      }),
    ).resolves.toEqual({ ok: true });
  });
});
