import { describe, expect, it } from "vitest";
import { cleanDeviceTrace } from "./device-recordings";

describe("cleanDeviceTrace", () => {
  it("keeps a sound pause list and loudness trace, rounded", () => {
    expect(
      cleanDeviceTrace({
        pauseSpans: [{ offsetMs: 1000.4, ms: 2500.6 }, { offsetMs: 5000, ms: 0 }],
        levelProfile: { stepMs: 1000, levels: [10.2, 99.6] },
      }),
    ).toEqual({
      pauseSpans: [{ offsetMs: 1000, ms: 2501 }],
      levelProfile: { stepMs: 1000, levels: [10, 100] },
    });
  });

  it("allows no trace at all", () => {
    expect(cleanDeviceTrace({})).toEqual({ pauseSpans: [], levelProfile: null });
  });

  it("refuses bad shapes", () => {
    expect(cleanDeviceTrace({ pauseSpans: "x" })).toBeNull();
    expect(cleanDeviceTrace({ pauseSpans: [{ offsetMs: -1, ms: 5 }] })).toBeNull();
    expect(cleanDeviceTrace({ levelProfile: { stepMs: 1000, levels: [101] } })).toBeNull();
    expect(cleanDeviceTrace({ levelProfile: { stepMs: 10, levels: [1] } })).toBeNull();
    expect(
      cleanDeviceTrace({ levelProfile: { stepMs: 1000, levels: Array(30_000).fill(1) } }),
    ).toBeNull();
  });
});
