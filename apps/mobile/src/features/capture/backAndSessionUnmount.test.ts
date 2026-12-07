import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * #624: Back or a session change during an active recording must run the
 * Stop-and-keep path before CaptureScreen unmounts, and capture state /
 * recorder ownership must live outside CaptureScreen so a take survives
 * unmount, session change, or forced exit.
 */
describe("phone capture Back and session change contract (#624)", () => {
  it("runs Stop-and-keep before closing CaptureScreen on Back instead of raw onClose", () => {
    const source = readFileSync(
      new URL("./CaptureScreen.tsx", import.meta.url),
      "utf8",
    );

    expect(source).not.toMatch(
      /<IconButton\s+label="Back to (walkthroughs|documents)"\s+onPress=\{onClose\}/,
    );
    expect(source).not.toMatch(/\buseAudioRecorder\s*\(/);
  });

  it("keeps the recorder and stop-and-keep handoff outside CaptureScreen for session changes", () => {
    const appSource = readFileSync(
      new URL("../../App.tsx", import.meta.url),
      "utf8",
    );

    expect(appSource).toMatch(/useAudioRecorder/);
    expect(appSource).toMatch(/activeAudioCapture/);
  });
});
