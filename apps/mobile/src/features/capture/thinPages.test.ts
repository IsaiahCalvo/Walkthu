import { expect, it } from "vitest";
import { keptThinPictures, thinPageOrder, thinPageRequests } from "./thinPages";

const pages = [0, 1, 2, 3].map(pageIndex => ({ pageIndex, sourcePageIndex: pageIndex + 10 }));
const image = (key: string) => ({ key, uri: "file:" + key, width: 400, height: 300 });
const images = { 0: image("a"), 1: image("b"), 2: image("c"), 3: image("d") };
const base = { pages, images, pageWidth: 300, heights: [225, 225, 225, 225], density: 3, level: "medium" as const, have: {} };

it("draws the page in use first, then the next, then the one before, of the pages drawn", () => {
  expect(thinPageOrder(1, [0, 1, 2, 3])).toEqual([1, 2, 0]);
  expect(thinPageOrder(0, [0, 1])).toEqual([0, 1]);
  expect(thinPageOrder(3, [3])).toEqual([3]);
});

it("asks for each at its fit width on this screen, with its saved picture's stamp and shape", () => {
  expect(thinPageRequests({ ...base, active: 1, shown: [0, 1, 2, 3] })).toEqual([
    { pageIndex: 1, sourceIndex: 11, pixels: 900, stamp: "b", aspect: 4 / 3 },
    { pageIndex: 2, sourceIndex: 12, pixels: 900, stamp: "c", aspect: 4 / 3 },
    { pageIndex: 0, sourceIndex: 10, pixels: 900, stamp: "a", aspect: 4 / 3 },
  ]);
  expect(thinPageRequests({ ...base, active: 1, shown: [0, 1, 2], level: "off" })).toEqual([]);
});

it("leaves out pages drawn at this level and size, blank pages, and pages with no picture yet", () => {
  const drawn = { pageIndex: 2, sourceIndex: 12, pixels: 900, stamp: "c", aspect: 4 / 3, level: "medium" as const };
  const requests = thinPageRequests({ ...base, active: 1, shown: [0, 1, 2],
    pages: [{ ...pages[0]!, blank: true }, pages[1]!, pages[2]!], have: { 2: drawn } });
  expect(requests.map(request => request.pageIndex)).toEqual([1]);
  // A new level, or a refreshed saved picture, asks again.
  expect(thinPageRequests({ ...base, active: 2, shown: [2], level: "thick", have: { 2: drawn } })).toHaveLength(1);
  expect(thinPageRequests({ ...base, active: 2, shown: [2], images: { ...images, 2: image("c2") }, have: { 2: drawn } }))
    .toHaveLength(1);
  expect(thinPageRequests({ ...base, active: 1, shown: [1], images: { 1: { ...image("b"), uri: null } } })).toEqual([]);
});

it("measures a turned page by its own width", () => {
  const turned = [{ pageIndex: 0, rotation: 90 }];
  expect(thinPageRequests({ ...base, pages: turned, active: 0, shown: [0], heights: [400] })[0]!.pixels).toBe(1200);
});

it("keeps only the pictures of pages still drawn", () => {
  const picture = (pageIndex: number) => ({ pageIndex, sourceIndex: pageIndex, pixels: 1, stamp: "", aspect: 1, level: "thin" as const });
  const have = { 0: picture(0), 1: picture(1), 2: picture(2) };
  expect(keptThinPictures(have, [0, 1, 2])).toBe(have);
  expect(Object.keys(keptThinPictures(have, [1, 2, 3]))).toEqual(["1", "2"]);
});
