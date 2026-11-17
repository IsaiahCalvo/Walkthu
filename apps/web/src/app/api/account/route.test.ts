import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  deletePreparedSupabaseAccount: vi.fn(),
}));

vi.mock("@/lib/supabase-admin", () => ({
  createSupabaseAdminClient: vi.fn(() => ({ auth: { getUser: mocks.getUser } })),
}));

vi.mock("@/lib/account-deletion", () => ({
  deletePreparedSupabaseAccount: mocks.deletePreparedSupabaseAccount,
}));

import { DELETE } from "./route";

const userId = "33333333-3333-4333-8333-333333333333";

function request(body: unknown, token: string | null = "phone-token") {
  return new Request("https://walkthru.example/api/account", {
    method: "DELETE",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({
    data: { user: { id: userId, email: "Tester@Example.com" } },
    error: null,
  });
  mocks.deletePreparedSupabaseAccount.mockResolvedValue({ ok: true });
});

describe("phone account deletion route", () => {
  it("requires the phone's sign-in", async () => {
    const response = await DELETE(request({ confirmation: "tester@example.com" }, null));
    expect(response.status).toBe(401);
    expect(mocks.deletePreparedSupabaseAccount).not.toHaveBeenCalled();
  });

  it("refuses a sign-in the server does not recognise", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: "bad jwt" } });
    const response = await DELETE(request({ confirmation: "tester@example.com" }));
    expect(response.status).toBe(401);
    expect(mocks.deletePreparedSupabaseAccount).not.toHaveBeenCalled();
  });

  it("deletes nothing unless the person typed their own email", async () => {
    for (const body of [{}, { confirmation: "someone@else.com" }, { confirmation: 7 }, null]) {
      const response = await DELETE(request(body));
      expect(response.status).toBe(400);
    }
    expect(mocks.deletePreparedSupabaseAccount).not.toHaveBeenCalled();
  });

  it("deletes the signed-in account with the web's own deletion", async () => {
    const response = await DELETE(request({ confirmation: "  tester@example.com " }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(mocks.deletePreparedSupabaseAccount).toHaveBeenCalledWith({
      admin: expect.anything(),
      userId,
    });
  });

  it("says so when the deletion fails", async () => {
    mocks.deletePreparedSupabaseAccount.mockResolvedValue({ ok: false, reason: "Couldn’t delete account." });
    const response = await DELETE(request({ confirmation: "tester@example.com" }));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false, reason: "Couldn’t delete account." });
  });
});
