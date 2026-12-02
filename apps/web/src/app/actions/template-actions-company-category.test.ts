import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

type DbRow = Record<string, unknown> & { id: string };

const mockState = vi.hoisted(() => ({
  user: {
    id: "owner-1",
    email: "owner@company.test",
    accountPlan: "enterprise",
    billingPlanId: "enterprise",
  },
  db: {
    templates: [] as DbRow[],
    node_types: [] as DbRow[],
  },
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => mockState.user),
}));

function createQuery(table: "templates" | "node_types") {
  let operation: "select" | "insert" = "select";
  let payload: Record<string, unknown> | null = null;
  const filters: Array<(row: DbRow) => boolean> = [];

  const execute = async () => {
    const rows = mockState.db[table];
    if (operation === "insert" && payload) {
      const created = {
        id: `${table}-${rows.length + 1}`,
        ...payload,
      } as DbRow;
      rows.push(created);
      return { data: created, error: null };
    }
    const matched = rows.filter((row) => filters.every((fn) => fn(row)));
    return { data: matched, error: null };
  };

  const query = {
    select: vi.fn(() => query),
    insert: vi.fn((nextPayload: Record<string, unknown>) => {
      operation = "insert";
      payload = nextPayload;
      return query;
    }),
    eq: vi.fn((column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    }),
    is: vi.fn((column: string, value: unknown) => {
      filters.push((row) => row[column] === value);
      return query;
    }),
    order: vi.fn(() => query),
    maybeSingle: vi.fn(async () => {
      const result = await execute();
      return {
        data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
        error: result.error,
      };
    }),
    single: vi.fn(async () => {
      const result = await execute();
      return {
        data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data,
        error: result.error,
      };
    }),
    then: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
  };

  return query;
}

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: (table: "templates" | "node_types") => createQuery(table),
  })),
}));

import { createTemplateNodeTypeAction } from "./template-actions";

describe("createTemplateNodeTypeAction Company organization_id (#591)", () => {
  beforeEach(() => {
    mockState.db = {
      templates: [
        {
          id: "tpl-company",
          owner_id: "owner-1",
          organization_id: "org-1",
          name: "Company Standard",
          deleted_at: null,
        },
        {
          id: "tpl-personal",
          owner_id: "owner-1",
          organization_id: null,
          name: "Personal",
          deleted_at: null,
        },
      ],
      node_types: [],
    };
  });

  it("copies the template's organization_id onto newly created categories", async () => {
    const result = await createTemplateNodeTypeAction({
      templateId: "tpl-company",
      name: "Intercom",
    });

    expect(result).toEqual({ ok: true, nodeTypeId: expect.any(String) });
    expect(mockState.db.node_types).toHaveLength(1);
    expect(mockState.db.node_types[0]).toMatchObject({
      template_id: "tpl-company",
      owner_id: "owner-1",
      organization_id: "org-1",
      name: "Intercom",
    });
  });

  it("stores organization_id as null for categories in personal templates", async () => {
    const result = await createTemplateNodeTypeAction({
      templateId: "tpl-personal",
      name: "Door",
    });

    expect(result).toEqual({ ok: true, nodeTypeId: expect.any(String) });
    expect(mockState.db.node_types).toHaveLength(1);
    expect(mockState.db.node_types[0]).toMatchObject({
      template_id: "tpl-personal",
      organization_id: null,
      name: "Door",
    });
  });
});
