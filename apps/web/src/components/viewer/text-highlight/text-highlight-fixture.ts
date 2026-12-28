import type { PageTextData } from "../floor-rail-pdf";

// A 600 x 400 px page (viewport scale 1) with two lines of 10 px text,
// each glyph 6 px wide. PDF y runs up, so line 1 sits nearer the top.
export function fakePageText(): PageTextData {
  const line1 = "Room 201 Lobby";
  const line2 = "Panel A";
  const items = [
    { str: line1, width: line1.length * 6, height: 10, transform: [10, 0, 0, 10, 100, 300], fontName: "f" },
    { str: line2, width: line2.length * 6, height: 10, transform: [10, 0, 0, 10, 100, 280], fontName: "f" },
  ];
  return {
    text: line1 + line2,
    items,
    ranges: [
      { start: 0, end: line1.length, itemIndex: 0 },
      { start: line1.length, end: line1.length + line2.length, itemIndex: 1 },
    ],
    viewportTransform: [1, 0, 0, -1, 0, 400],
    viewportSize: { width: 600, height: 400 },
  };
}

/** The same page with one more line, "STAIR 2", that reads up the side: 10 px text, from (50, 300) to (50, 258) on screen. */
export function fakeSidewaysText(): PageTextData {
  const page = fakePageText();
  const str = "STAIR 2";
  return {
    ...page,
    text: page.text + str,
    items: [...page.items, { str, width: str.length * 6, height: 10, transform: [0, 10, -10, 0, 50, 100], fontName: "f" }],
    ranges: [...page.ranges, { start: page.text.length, end: page.text.length + str.length, itemIndex: 2 }],
  };
}
