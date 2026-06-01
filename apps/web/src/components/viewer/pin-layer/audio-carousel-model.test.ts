import { describe, expect, it } from "vitest";
import {
  WAVE_BARS,
  deterministicEnvelope,
  getAudioCarouselPendingKey,
  getAudioCarouselTotalCount,
  getIndexAfterPendingKeyChange,
  getNextAudioCarouselIndex,
  getPreviousAudioCarouselIndex,
  getSafeAudioCarouselIndex,
  getVisibleAudioItems,
  hasAudioCarouselPendingSlide,
  isAudioCarouselPendingSlide,
} from "./audio-carousel-model";

describe("deterministicEnvelope", () => {
  it("returns a stable bounded waveform for the same seed", () => {
    const first = deterministicEnvelope("audio-1");
    const second = deterministicEnvelope("audio-1");

    expect(first).toEqual(second);
    expect(first).toHaveLength(WAVE_BARS);
    expect(first.every((value) => value >= 0.15 && value <= 1)).toBe(true);
  });

  it("varies the waveform for different seeds", () => {
    expect(deterministicEnvelope("audio-1")).not.toEqual(deterministicEnvelope("audio-2"));
  });
});

describe("audio carousel model", () => {
  it("filters the confirmed media record while a matching pending preview remains", () => {
    const items = [{ id: "a" }, { id: "pending-media" }, { id: "c" }];

    expect(getVisibleAudioItems(items, "pending-media")).toEqual([{ id: "a" }, { id: "c" }]);
    expect(getVisibleAudioItems(items)).toBe(items);
  });

  it("builds pending keys with recording and uploading taking priority", () => {
    const pendingAudio = { id: "local-1", status: "uploaded" as const };

    expect(getAudioCarouselPendingKey({ recording: { elapsedMs: 1 }, uploading: true, pendingAudio }))
      .toBe("recording");
    expect(getAudioCarouselPendingKey({ recording: undefined, uploading: true, pendingAudio })).toBe(
      "uploading",
    );
    expect(getAudioCarouselPendingKey({ recording: undefined, uploading: false, pendingAudio }))
      .toBe("pending:local-1:uploaded");
    expect(getAudioCarouselPendingKey({ recording: undefined, uploading: false, pendingAudio: null }))
      .toBe("none");
  });

  it("keeps pending slide count and index behavior stable", () => {
    expect(hasAudioCarouselPendingSlide({
      recording: undefined,
      uploading: false,
      pendingAudio: null,
    })).toBe(false);
    expect(hasAudioCarouselPendingSlide({
      recording: undefined,
      uploading: true,
      pendingAudio: null,
    })).toBe(true);
    expect(getAudioCarouselTotalCount(2, true)).toBe(3);
    expect(getIndexAfterPendingKeyChange({ index: 0, pendingSlide: true, totalCount: 3 })).toBe(2);
    expect(getIndexAfterPendingKeyChange({ index: 5, pendingSlide: false, totalCount: 2 })).toBe(1);
    expect(getSafeAudioCarouselIndex(5, 3)).toBe(2);
    expect(isAudioCarouselPendingSlide({
      pendingSlide: true,
      safeIndex: 2,
      visibleItemCount: 2,
    })).toBe(true);
  });

  it("clamps arrow navigation to carousel bounds", () => {
    expect(getPreviousAudioCarouselIndex(0)).toBe(0);
    expect(getPreviousAudioCarouselIndex(2)).toBe(1);
    expect(getNextAudioCarouselIndex(1, 3)).toBe(2);
    expect(getNextAudioCarouselIndex(2, 3)).toBe(2);
  });
});
