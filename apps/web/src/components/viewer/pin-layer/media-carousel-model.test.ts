import { describe, expect, it } from "vitest";
import {
  getInitialMediaCarouselIndex,
  getLatestPendingMediaCarouselIndex,
  getMediaCarouselIndexAfterDelete,
  getMediaCarouselTotalCount,
  getNextMediaCarouselIndex,
  getPendingMediaUploadIndex,
  getPreviousMediaCarouselIndex,
  getSafeMediaCarouselIndex,
  getVisibleMediaItems,
  isMediaCarouselPendingSlide,
} from "./media-carousel-model";

describe("media carousel model", () => {
  it("filters confirmed media while matching pending uploads remain", () => {
    const items = [{ id: "a" }, { id: "pending-media" }, { id: "c" }];

    expect(getVisibleMediaItems(items, [{ mediaId: "pending-media" }])).toEqual(
      [{ id: "a" }, { id: "c" }],
    );
    expect(getVisibleMediaItems(items, [])).toBe(items);
    expect(getVisibleMediaItems(items, [{ mediaId: undefined }])).toBe(items);
  });

  it("defaults to the latest confirmed media item", () => {
    expect(getInitialMediaCarouselIndex(0)).toBe(0);
    expect(getInitialMediaCarouselIndex(1)).toBe(0);
    expect(getInitialMediaCarouselIndex(3)).toBe(2);
  });

  it("keeps total count, safe index, and pending slide math stable", () => {
    expect(getMediaCarouselTotalCount(2, 3)).toBe(5);
    expect(getSafeMediaCarouselIndex(8, 5)).toBe(4);
    expect(getSafeMediaCarouselIndex(8, 0)).toBe(0);
    expect(
      isMediaCarouselPendingSlide({ safeIndex: 2, visibleItemCount: 2 }),
    ).toBe(true);
    expect(
      isMediaCarouselPendingSlide({ safeIndex: 1, visibleItemCount: 2 }),
    ).toBe(false);
    expect(
      getPendingMediaUploadIndex({ safeIndex: 4, visibleItemCount: 2 }),
    ).toBe(2);
    expect(
      getLatestPendingMediaCarouselIndex({
        visibleItemCount: 2,
        pendingUploadCount: 3,
      }),
    ).toBe(4);
  });

  it("preserves delete and arrow navigation bounds", () => {
    expect(
      getMediaCarouselIndexAfterDelete({ safeIndex: 2, visibleItemCount: 3 }),
    ).toBe(1);
    expect(
      getMediaCarouselIndexAfterDelete({ safeIndex: 1, visibleItemCount: 3 }),
    ).toBe(1);
    expect(getPreviousMediaCarouselIndex(0)).toBe(0);
    expect(getPreviousMediaCarouselIndex(2)).toBe(1);
    expect(getNextMediaCarouselIndex(1, 3)).toBe(2);
    expect(getNextMediaCarouselIndex(2, 3)).toBe(2);
  });
});
