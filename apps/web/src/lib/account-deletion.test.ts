import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  getPublicSupabaseEnv: () => ({ url: "https://suite.example", publishableKey: "public-key" }),
}));

import { deleteSuiteAccount } from "./account-deletion";

function answer(status: number, body: unknown) {
  return vi.fn<typeof fetch>().mockResolvedValue(Response.json(body, { status }));
}

describe("deleteSuiteAccount", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks the suite's one deletion, as the person themselves", async () => {
    const fetchImpl = answer(200, { deleted: true });
    await expect(deleteSuiteAccount("person-token", fetchImpl)).resolves.toEqual({ ok: true });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe("https://suite.example/functions/v1/delete-account");
    expect(init).toMatchObject({
      method: "POST",
      headers: { apikey: "public-key", Authorization: "Bearer person-token" },
      body: JSON.stringify({ confirmation: "DELETE" }),
      // Cloudflare throws on "error" before the call goes out (KAL-1017).
      redirect: "manual",
    });
  });

  it("passes on why nothing was deleted yet", async () => {
    const reason = "Account deletion cannot safely cancel billing right now. Please try again later.";
    await expect(deleteSuiteAccount("person-token", answer(503, { error: reason }))).resolves.toEqual({
      ok: false,
      reason,
    });
  });

  it("passes on that the only owner of a company must hand it on first", async () => {
    const reason = "You're the only owner of a company. Make someone else an owner, or cancel its plan and delete it, then delete your account. Nothing was deleted.";
    await expect(deleteSuiteAccount("person-token", answer(409, { error: reason }))).resolves.toEqual({
      ok: false,
      reason,
    });
  });

  it("never says deleted unless the server did", async () => {
    const failed = { ok: false, reason: "Couldn’t delete account. Try again or contact support." };
    await expect(deleteSuiteAccount("t", answer(200, {}))).resolves.toEqual(failed);
    await expect(deleteSuiteAccount("t", answer(500, { error: "stack detail" }))).resolves.toEqual(failed);
    await expect(
      deleteSuiteAccount("t", vi.fn<typeof fetch>().mockRejectedValue(new Error("offline"))),
    ).resolves.toEqual(failed);
  });
});
