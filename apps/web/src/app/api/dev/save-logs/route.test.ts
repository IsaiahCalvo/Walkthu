import type { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST } from "./route";

function devRequest(init?: RequestInit) {
  return new Request("http://localhost:3000/api/dev/save-logs", {
    method: "POST",
    ...init,
    headers: {
      "content-type": "application/json",
      "x-walkthrough-dev-route": "1",
      ...(init?.headers ?? {}),
    },
  }) as NextRequest;
}

describe("dev save logs API", () => {
  it("rejects requests without the dev route header", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/dev/save-logs", {
        method: "POST",
        body: JSON.stringify({ console: [] }),
      }) as NextRequest,
    );

    expect(response.status).toBe(403);
    await expect(response.text()).resolves.toBe("forbidden");
  });

  it("rejects cross-origin requests even with the dev route header", async () => {
    const response = await POST(
      devRequest({
        body: JSON.stringify({ console: [] }),
        headers: {
          origin: "https://example.invalid",
        },
      }),
    );

    expect(response.status).toBe(403);
    await expect(response.text()).resolves.toBe("forbidden");
  });

  it("rejects oversized bodies before parsing JSON", async () => {
    const response = await POST(
      devRequest({
        body: "x",
        headers: {
          "content-length": "1000001",
        },
      }),
    );

    expect(response.status).toBe(413);
    await expect(response.text()).resolves.toBe("body too large");
  });
});
