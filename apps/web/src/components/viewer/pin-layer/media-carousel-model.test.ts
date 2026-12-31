import { describe, expect, it } from "vitest";
import { getVisibleMediaItems } from "./media-carousel-model";

describe("media carousel model", () => {
  it("filters confirmed media while matching pending uploads remain", () => {
    const items = [{ id: "a" }, { id: "pending-media" }, { id: "c" }];

    expect(getVisibleMediaItems(items, [{ mediaId: "pending-media" }])).toEqual(
      [{ id: "a" }, { id: "c" }],
    );
    expect(getVisibleMediaItems(items, [])).toBe(items);
    expect(getVisibleMediaItems(items, [{ mediaId: undefined }])).toBe(items);
  });
});
