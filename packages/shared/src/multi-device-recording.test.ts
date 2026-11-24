import { describe, expect, it } from "vitest";
import {
  appendPauseSpan,
  audioOffsetToClockMs,
  bestAudioAt,
  clockMsToAudioOffset,
  deviceLabelFromUserAgent,
  groupOverlappingRecordings,
  levelFromDbfs,
  levelProfileFromSamples,
  pickBestAudioSegments,
  recordingClockSpans,
  stitchSessionTranscript,
  type TimelineRecording,
} from "./multi-device-recording";

const T0 = Date.parse("2026-11-23T15:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const flat = (level: number, seconds: number) => ({
  stepMs: 1000,
  levels: Array.from({ length: seconds }, () => level),
});

describe("clock timeline", () => {
  const paused: TimelineRecording = {
    id: "ipad",
    startedAt: at(0),
    durationMs: 20_000,
    pauseSpans: [{ offsetMs: 10_000, ms: 5_000 }],
  };

  it("maps audio positions to the clock across a pause", () => {
    expect(audioOffsetToClockMs(paused, 4_000)).toBe(T0 + 4_000);
    expect(audioOffsetToClockMs(paused, 12_000)).toBe(T0 + 17_000);
  });

  it("lists the stretches that have audio", () => {
    expect(recordingClockSpans(paused)).toEqual([
      { startMs: T0, endMs: T0 + 10_000, offsetMs: 0 },
      { startMs: T0 + 15_000, endMs: T0 + 25_000, offsetMs: 10_000 },
    ]);
  });

  it("finds no audio during a pause or outside the recording", () => {
    expect(clockMsToAudioOffset(paused, T0 + 12_000)).toBeNull();
    expect(clockMsToAudioOffset(paused, T0 - 1)).toBeNull();
    expect(clockMsToAudioOffset(paused, T0 + 25_000)).toBeNull();
    expect(clockMsToAudioOffset(paused, T0 + 16_000)).toBe(11_000);
  });

  it("keeps the pause from the server's times on Resume", () => {
    expect(
      appendPauseSpan({
        pauseSpans: [{ offsetMs: 1_000, ms: 2_000 }],
        startedAt: at(0),
        pausedAt: at(10_000),
        resumedAt: new Date(T0 + 13_000),
        pausedDurationBeforeMs: 2_000,
      }),
    ).toEqual([
      { offsetMs: 1_000, ms: 2_000 },
      { offsetMs: 8_000, ms: 3_000 },
    ]);
  });
});

describe("best audio across devices", () => {
  it("uses the louder device, and the other one where only it heard", () => {
    // Phone in a pocket records the whole walk, quietly. The iPad is held up,
    // louder, but dies 30 s in.
    const phone: TimelineRecording = {
      id: "phone",
      startedAt: at(0),
      durationMs: 60_000,
      levelProfile: flat(30, 60),
    };
    const ipad: TimelineRecording = {
      id: "ipad",
      startedAt: at(2_000),
      durationMs: 28_000,
      levelProfile: flat(70, 28),
    };
    expect(pickBestAudioSegments([phone, ipad])).toEqual([
      { recordingId: "phone", clockStartMs: T0, clockEndMs: T0 + 2_000, offsetMs: 0 },
      { recordingId: "ipad", clockStartMs: T0 + 2_000, clockEndMs: T0 + 30_000, offsetMs: 0 },
      {
        recordingId: "phone",
        clockStartMs: T0 + 30_000,
        clockEndMs: T0 + 60_000,
        offsetMs: 30_000,
      },
    ]);
    expect(bestAudioAt([phone, ipad], T0 + 45_000)).toEqual({
      recordingId: "phone",
      offsetMs: 45_000,
    });
    expect(bestAudioAt([phone, ipad], T0 + 10_000)).toEqual({
      recordingId: "ipad",
      offsetMs: 8_000,
    });
  });

  it("does not jump between devices for a small difference", () => {
    const a: TimelineRecording = {
      id: "a",
      startedAt: at(0),
      durationMs: 20_000,
      levelProfile: { stepMs: 1000, levels: [60, 60, 60, 60, 60, ...Array(15).fill(50)] },
    };
    const b: TimelineRecording = {
      id: "b",
      startedAt: at(0),
      durationMs: 20_000,
      levelProfile: flat(55, 20),
    };
    expect(pickBestAudioSegments([a, b]).map((s) => s.recordingId)).toEqual(["a"]);
  });

  it("skips a recording whose audio never reached the server", () => {
    const lost: TimelineRecording = {
      id: "lost",
      startedAt: at(0),
      durationMs: 10_000,
      levelProfile: flat(90, 10),
      hasAudio: false,
    };
    const kept: TimelineRecording = {
      id: "kept",
      startedAt: at(0),
      durationMs: 10_000,
    };
    expect(pickBestAudioSegments([lost, kept]).map((s) => s.recordingId)).toEqual([
      "kept",
    ]);
  });
});

describe("walk sessions", () => {
  it("groups recordings that overlap into one session", () => {
    const phone = { id: "phone", startedAt: at(0), durationMs: 60_000 };
    const ipad = { id: "ipad", startedAt: at(5_000), durationMs: 20_000 };
    const later = { id: "later", startedAt: at(3_600_000), durationMs: 10_000 };
    const live = { id: "live", startedAt: at(3_605_000), durationMs: null };
    expect(
      groupOverlappingRecordings([later, ipad, phone, live]).map((g) => g.map((r) => r.id)),
    ).toEqual([["phone", "ipad"], ["later", "live"]]);
  });
});

describe("device words", () => {
  it("names devices in plain words", () => {
    expect(
      deviceLabelFromUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iPhone");
    expect(
      deviceLabelFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
        5,
      ),
    ).toBe("Safari on iPad");
    expect(
      deviceLabelFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      ),
    ).toBe("Chrome on Mac");
  });

  it("turns dBFS into a 0-100 level", () => {
    expect(levelFromDbfs(-60)).toBe(0);
    expect(levelFromDbfs(-30)).toBe(50);
    expect(levelFromDbfs(0)).toBe(100);
    expect(levelFromDbfs(-Infinity)).toBe(0);
  });
});

describe("phone level readings", () => {
  it("makes one value per second, filling skipped seconds from the nearest reading", () => {
    expect(
      levelProfileFromSamples(
        [
          { atMs: 400, level: 10 },
          { atMs: 1500, level: 50 },
          // 2 s to 4 s skipped while the app was in the background
          { atMs: 4600, level: 80 },
        ],
        5000,
      ),
    ).toEqual({ stepMs: 1000, levels: [10, 50, 50, 80, 80] });
  });

  it("has no trace without readings", () => {
    expect(levelProfileFromSamples([], 5000)).toBeNull();
  });
});

describe("one transcript across devices", () => {
  const phone: TimelineRecording = {
    id: "phone",
    startedAt: at(0),
    durationMs: 60_000,
    levelProfile: flat(30, 60),
  };
  const ipad: TimelineRecording = {
    id: "ipad",
    startedAt: at(2_000),
    durationMs: 28_000,
    levelProfile: flat(70, 28),
  };
  const segments = pickBestAudioSegments([phone, ipad]);
  const cues = {
    // The phone heard the whole walk, quietly.
    phone: [
      { startMs: 0, endMs: 1_500, text: "Starting at the lobby." },
      { startMs: 5_000, endMs: 8_000, text: "camra by the dor" },
      { startMs: 40_000, endMs: 44_000, text: "Last one in the stairwell." },
    ],
    // The iPad, held up, heard 2 s to 30 s clearly. Its positions start at its own 0.
    ipad: [{ startMs: 3_000, endMs: 6_000, text: "Camera by the door." }],
  };

  it("takes each stretch's words from the device picked for it", () => {
    expect(stitchSessionTranscript([phone, ipad], segments, cues)).toEqual([
      { recordingId: "phone", textRecordingId: "phone", playMs: 0, clockMs: T0, text: "Starting at the lobby." },
      { recordingId: "ipad", textRecordingId: "ipad", playMs: 5_000, clockMs: T0 + 5_000, text: "Camera by the door." },
      {
        recordingId: "phone",
        textRecordingId: "phone",
        playMs: 40_000,
        clockMs: T0 + 40_000,
        text: "Last one in the stairwell.",
      },
    ]);
  });

  it("uses another device's words where the clearest has no transcript yet", () => {
    const lines = stitchSessionTranscript([phone, ipad], segments, { phone: cues.phone });
    expect(lines.map((line) => [line.recordingId, line.textRecordingId, line.text])).toEqual([
      ["phone", "phone", "Starting at the lobby."],
      ["ipad", "phone", "camra by the dor"],
      ["phone", "phone", "Last one in the stairwell."],
    ]);
  });

  it("has no lines without transcripts", () => {
    expect(stitchSessionTranscript([phone, ipad], segments, {})).toEqual([]);
  });
});
