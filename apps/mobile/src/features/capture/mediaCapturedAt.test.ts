import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * media_assets.captured_at_ms is a wall-clock ms epoch on the server
 * (see supabase/migrations/20260430132038_widen_captured_at_ms_to_bigint.sql
 * and apps/web media-actions / global-media-outbox using Date.now()).
 * Phone CaptureScreen must stamp uploads with Date.now(), not recording elapsedMs.
 */
describe("phone media captured_at_ms contract", () => {
  it("stamps uploads with wall-clock epoch ms like the web, not recording elapsedMs", () => {
    const source = readFileSync(
      new URL("./CaptureScreen.tsx", import.meta.url),
      "utf8",
    );
    const handleCamera = source.slice(
      source.indexOf("async function handleCameraCapture"),
      source.indexOf("async function runSync"),
    );

    expect(handleCamera).toMatch(/capturedAtMs:\s*Date\.now\(\)/);
    expect(handleCamera).not.toMatch(/capturedAtMs:\s*elapsedMs/);
  });
});
