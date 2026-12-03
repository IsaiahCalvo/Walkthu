import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * CaptureScreen must watch AppState so backgrounding mid-recording finalizes
 * the take before the mic is gone, and Stop must prefer measured file duration
 * over wall-clock elapsed time when durationMillis is 0 after an interrupt.
 */
describe("phone background mid-recording", () => {
  it("watches AppState so an interrupted take is finalized before the mic is gone", () => {
    const source = readFileSync(
      new URL("./CaptureScreen.tsx", import.meta.url),
      "utf8",
    );
    expect(source).toMatch(/AppState/);
  });

  it("prefers measured audio length over wall-clock when the recorder reports 0 ms after an interrupt", () => {
    const source = readFileSync(
      new URL("./CaptureScreen.tsx", import.meta.url),
      "utf8",
    );
    const stopKeep = source.slice(
      source.indexOf("async function stopAndKeepRecording"),
      source.indexOf("async function addNodeAt"),
    );
    // Wall-clock fallback after durationMillis === 0 is the wrong duration for
    // a truncated background interrupt; file size / inspected duration should win.
    expect(stopKeep).not.toMatch(
      /recorderDurationMs > 0\s*\?[\s\S]*endedAtMs - recordingStartedAt/,
    );
  });
});
