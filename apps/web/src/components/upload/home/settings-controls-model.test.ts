import { describe, expect, it } from "vitest";
import {
  transcriptionModeOptions,
} from "./settings-controls-model";

describe("settings controls model", () => {
  it("marks cloud transcription unavailable when the plan cannot use it", () => {
    expect(transcriptionModeOptions(false)).toEqual([
      { id: "auto", label: "Auto" },
      { id: "offline", label: "Offline" },
      { id: "cloud", label: "Cloud", disabled: true },
    ]);

    expect(transcriptionModeOptions(true)[2]).toEqual({
      id: "cloud",
      label: "Cloud",
      disabled: false,
    });
  });
});
