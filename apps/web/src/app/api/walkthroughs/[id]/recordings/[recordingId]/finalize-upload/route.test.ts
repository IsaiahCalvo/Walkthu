import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { POST } from "./route";

const context = {
  params: Promise.resolve({
    id: "11111111-1111-4111-8111-111111111111",
    recordingId: "22222222-2222-4222-8222-222222222222",
  }),
};

describe("mobile audio finalization route", () => {
  it("requires a bearer session", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      context,
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "unauthorized",
      reason: "Authentication required.",
    });
  });

  it("rejects malformed authenticated bodies before creating clients", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ clientId: "modified" }),
      }),
      context,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: "invalid_request",
    });
  });

  it("rejects an oversized streamed body despite a forged Content-Length", async () => {
    const response = await POST(
      new Request("https://walkthru.example/api/finalize", {
        method: "POST",
        headers: {
          authorization: "Bearer access-token",
          "content-type": "application/json",
          "content-length": "1",
        },
        body: JSON.stringify({ padding: "x".repeat(16 * 1024) }),
      }),
      context,
    );

    expect(response.status).toBe(400);
  });
});
