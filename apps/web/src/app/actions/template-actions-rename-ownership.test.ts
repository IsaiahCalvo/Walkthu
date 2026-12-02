import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

type DbRow = Record<string, unknown> & { id: string };

const mockState = vi.hoisted(() => ({
  user: {
    id: "member-2",
    email: "member@company.test",
    accountPlan: "enterprise",
    billingPlanId: "enterprise",
  },
  templates: [] as DbRow[],
}));

vi.mock("@/lib/auth", () => ({
  requireUser: vi.fn(async () => mockState.user),
}));

function createQuery() {
  let operation: "select" | "update" = "select";
  let payload: Record<string, unknown> | null = null;
  const filters: Array<(row: DbRow) => boolean> = [];

  const execute = async () => {
    const matched = mockState.templates.filter((row) =>
      filters.every((fn) => fn(row)),
    );
    if (operation === "update" && payload) {
      for (const row of matched) Object.assign(row, payload);
      return { data: matched, error: null };
    }
    return { data: matched, error: null };
  };

  const query = {
    select: vi.fn(() => query),
    update: vi.fn((nextPayload: Record<string, unknown>) => {
      operation = "update";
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
    then: (
      resolve: (value: unknown) => unknown,
      reject?: (reason: unknown) => unknown,
    ) => execute().then(resolve, reject),
  };

  return query;
}

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: () => createQuery(),
  })),
}));

import { updateTemplateAction } from "./template-actions";

describe("updateTemplateAction ownership check (#593)", () => {
  beforeEach(() => {
    mockState.user = {
      id: "member-2",
      email: "member@company.test",
      accountPlan: "enterprise",
      billingPlanId: "enterprise",
    };
    mockState.templates = [
      {
        id: "tpl-company",
        owner_id: "owner-1",
        organization_id: "org-1",
        name: "Company Standard",
        description: null,
        deleted_at: null,
      },
    ];
  });

  it("returns a clear failure when a non-owner tries to rename a Company template (0 rows updated)", async () => {
    const result = await updateTemplateAction({
      templateId: "tpl-company",
      name: "Renamed By Member",
    });

    expect(result).toEqual({
      ok: false,
      reason: expect.stringMatching(/owner/i),
    });
    expect(mockState.templates[0]?.name).toBe("Company Standard");
  });

  it("succeeds when the owner renames their template", async () => {
    mockState.user.id = "owner-1";
    const result = await updateTemplateAction({
      templateId: "tpl-company",
      name: "Owner Renamed",
    });

    expect(result).toEqual({ ok: true });
    expect(mockState.templates[0]?.name).toBe("Owner Renamed");
  });
});
