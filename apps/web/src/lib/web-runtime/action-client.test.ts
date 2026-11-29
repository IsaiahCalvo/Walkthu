import { afterEach, describe, expect, it, vi } from "vitest";
import { invokeServerAction, ServerActionError } from "./action-client";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("invokeServerAction", () => {
  it("throws ServerActionError when the endpoint returns a 404 HTML page", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<!doctype html><html><body>404 Not Found</body></html>", {
        status: 404,
        headers: { "content-type": "text/html" },
      }),
    );

    await expect(
      invokeServerAction("app/auth/actions", "signInAction", [new FormData()]),
    ).rejects.toMatchObject({
      name: "ServerActionError",
      status: 404,
      isTransportError: true,
    });
  });

  it("throws ServerActionError when the endpoint returns a 200 HTML SPA fallback instead of JSON", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("<!doctype html><html><body>Walkthru SPA</body></html>", {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
    );

    await expect(
      invokeServerAction("app/auth/actions", "signInAction", [new FormData()]),
    ).rejects.toMatchObject({
      name: "ServerActionError",
      status: 200,
      isTransportError: true,
    });
  });

  it("throws ServerActionError on network failure", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    const error = await invokeServerAction("app/auth/actions", "signInAction", [
      new FormData(),
    ]).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServerActionError);
    expect((error as ServerActionError).isTransportError).toBe(true);
  });

  it("throws ServerActionError on JSON error envelopes and returns result on ok envelopes", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        Response.json({ ok: false, error: "Invalid request." }, { status: 400 }),
      )
      .mockResolvedValueOnce(Response.json({ ok: true, result: { saved: true } }));

    await expect(
      invokeServerAction("app/actions/account-actions", "acceptOrganizationInviteAction", ["tok"]),
    ).rejects.toMatchObject({
      name: "ServerActionError",
      status: 400,
      message: "Invalid request.",
    });

    await expect(
      invokeServerAction("app/actions/account-actions", "acceptOrganizationInviteAction", ["tok"]),
    ).resolves.toEqual({ saved: true });
  });
});
