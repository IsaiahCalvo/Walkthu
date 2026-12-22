import { describe, expect, it } from "vitest";
import { billableResponseJsonRecord, fetchBillableProvider } from "./billable-provider-fetch";

describe("fetchBillableProvider", () => {
  it("calls fetch on its own, as Cloudflare's fetch needs", async () => {
    // Cloudflare throws "Illegal invocation" when fetch has another object as `this`.
    const fetchImpl = async function (this: unknown) {
      if (this !== undefined) throw new TypeError("Illegal invocation");
      return Response.json({ text: "Camera one" });
    } as typeof fetch;

    const response = await fetchBillableProvider({
      fetchImpl,
      url: "https://engine.example/transcribe",
      timeoutMs: 1_000,
    });

    expect(await billableResponseJsonRecord(response)).toEqual({ text: "Camera one" });
  });
});
