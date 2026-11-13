import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  createAdmin: vi.fn(),
  sendOwnerEmail: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createAdmin }));
vi.mock("@/lib/crash-summary", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/crash-summary")>()),
  sendOwnerEmail: mocks.sendOwnerEmail,
}));

import { GET } from "./route";

function fakeAdmin(rows: unknown[], options: { readError?: boolean } = {}) {
  const deleted: string[] = [];
  const from = vi.fn(() => ({
    select: () => ({
      gte: () => ({
        order: () => ({
          limit: async () =>
            options.readError ? { data: null, error: { message: "x" } } : { data: rows, error: null },
        }),
      }),
    }),
    delete: () => ({
      lt: async (_column: string, cutoff: string) => {
        deleted.push(cutoff);
        return { error: null };
      },
    }),
  }));
  return { admin: { from }, deleted };
}

const authed = () =>
  new Request("https://app.example/api/internal/crash-summary", {
    headers: { authorization: "Bearer cron-secret" },
  });

describe("daily crash summary cron", () => {
  const previous = process.env.CRON_SECRET;
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "cron-secret";
    mocks.sendOwnerEmail.mockResolvedValue({ sent: true });
  });
  afterEach(() => {
    process.env.CRON_SECRET = previous;
  });

  it("refuses calls without the cron secret", async () => {
    const response = await GET(new Request("https://app.example/api/internal/crash-summary"));
    expect(response.status).toBe(401);
    expect(mocks.createAdmin).not.toHaveBeenCalled();
  });

  it("emails one summary when there were crashes, then prunes old reports", async () => {
    const { admin, deleted } = fakeAdmin([
      { kind: "error", message: "a", platform: "web-phone", route: "/", repeats: 3, received_at: "x" },
    ]);
    mocks.createAdmin.mockReturnValue(admin);
    const body = await (await GET(authed())).json();

    expect(body).toMatchObject({ ok: true, total: 3, groups: 1, emailed: true });
    expect(mocks.sendOwnerEmail).toHaveBeenCalledOnce();
    expect(mocks.sendOwnerEmail.mock.calls[0][0].subject).toMatch(/^Walkthru: 3 crashes on /);
    expect(deleted).toHaveLength(1);
    const ageDays = (Date.now() - Date.parse(deleted[0])) / 86_400_000;
    expect(Math.round(ageDays)).toBe(30);
  });

  it("sends nothing on a quiet day", async () => {
    const { admin } = fakeAdmin([]);
    mocks.createAdmin.mockReturnValue(admin);
    const body = await (await GET(authed())).json();
    expect(body).toMatchObject({ ok: true, total: 0, emailed: false, reason: "no crashes" });
    expect(mocks.sendOwnerEmail).not.toHaveBeenCalled();
  });

  it("answers 500 when the table cannot be read", async () => {
    const { admin } = fakeAdmin([], { readError: true });
    mocks.createAdmin.mockReturnValue(admin);
    expect((await GET(authed())).status).toBe(500);
  });
});
