import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ mobileAppUrl: () => "https://walkthru.example" }));

import { confirmsAccountEmail, deleteMobileAccount } from "./accountDeletion";

function reply(status: number, body: unknown) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe("deleteMobileAccount", () => {
  it("sends the typed email with the phone's sign-in to the web's account route", async () => {
    const fetchImpl = reply(200, { ok: true });
    await expect(
      deleteMobileAccount({ accessToken: "tok", confirmation: "me@example.com" }, { fetchImpl }),
    ).resolves.toEqual({ ok: true });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://walkthru.example/api/account");
    expect(init.method).toBe("DELETE");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(JSON.parse(String(init.body))).toEqual({ confirmation: "me@example.com" });
  });

  it("passes the server's reason back when it refuses", async () => {
    await expect(
      deleteMobileAccount(
        { accessToken: "tok", confirmation: "x" },
        { fetchImpl: reply(400, { ok: false, reason: "Confirm account deletion with your full email address." }) },
      ),
    ).resolves.toEqual({ ok: false, reason: "Confirm account deletion with your full email address." });
  });

  it("says the server couldn't be reached when offline", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("Network request failed");
    });
    const result = await deleteMobileAccount({ accessToken: "tok", confirmation: "x" }, { fetchImpl });
    expect(result.ok).toBe(false);
  });
});

describe("confirmsAccountEmail", () => {
  it("matches the account's own email only", () => {
    expect(confirmsAccountEmail("  Me@Example.com ", "me@example.com")).toBe(true);
    expect(confirmsAccountEmail("me@example.co", "me@example.com")).toBe(false);
    expect(confirmsAccountEmail("", null)).toBe(false);
  });
});
