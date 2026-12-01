import { describe, expect, it } from "vitest";

import { walkWordHints } from "./transcription-word-hints";

describe("walkWordHints", () => {
  it("puts Categories first, drops repeats and plain numbers", () => {
    expect(
      walkWordHints({
        categories: ["PTZ Camera", "Card Reader"],
        titles: ["Lobby entrance", "ptz camera", "12", "  IDF-2  ", ""],
      }),
    ).toEqual(["PTZ Camera", "Card Reader", "Lobby entrance", "IDF-2"]);
  });

  it("stops at 60 words", () => {
    const titles = Array.from({ length: 100 }, (_, index) => `Room ${index}`);
    expect(walkWordHints({ categories: [], titles })).toHaveLength(60);
  });
});
