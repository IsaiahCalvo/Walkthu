// @vitest-environment jsdom
import { expect, it } from "vitest";
import { cleanPastedNote } from "./clean-pasted-note";

const { transformPastedHTML: html, transformPastedText: text } = cleanPastedNote;

it("takes the signs nobody sees out of a note's paste, and keeps its style", () => {
  expect(text("Cam\u00adera\u200b 1\u2028door\ufeff")).toBe("Camera 1\ndoor");
  expect(html("<body><!--StartFragment--><p>Cam&shy;era <b>1\u2028by</b> the\ufeff door</p></body>")).toContain("<p>Camera <b>1<br>by</b> the door</p>");
});

it("leaves any other paste as it came", () => {
  const plain = '<meta charset="utf-8"><p data-pm-slice="1 1 []">Door <i>5″</i>\r\nمرحبا\u200f</p>';
  expect(html(plain)).toBe(plain);
});
