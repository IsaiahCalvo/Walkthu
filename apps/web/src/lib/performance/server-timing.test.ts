import { describe, expect, it } from "vitest";
import {
  createServerTiming,
  jsonWithServerTiming,
  withServerTiming,
} from "./server-timing";

describe("createServerTiming", () => {
  it("records async and sync durations as a Server-Timing header", async () => {
    const samples = [10, 15.25, 20, 23.6];
    const timing = createServerTiming(() => samples.shift() ?? 23.6);

    const syncValue = timing.measureSync("parse params", () => 42);
    const asyncValue = await timing.measure("db.query", async () => "ok");

    expect(syncValue).toBe(42);
    expect(asyncValue).toBe("ok");
    expect(timing.toHeader()).toBe("parse-params;dur=5.3, db.query;dur=3.6");
  });

  it("attaches timings to normal and JSON responses", async () => {
    const timing = createServerTiming(() => 0);
    timing.addMetric("auth", 1.23);

    const response = withServerTiming(new Response("ok"), timing);
    expect(response.headers.get("Server-Timing")).toBe("auth;dur=1.2");

    const jsonResponse = jsonWithServerTiming({ ok: true }, timing);
    expect(jsonResponse.headers.get("Server-Timing")).toBe("auth;dur=1.2");
  });
});
