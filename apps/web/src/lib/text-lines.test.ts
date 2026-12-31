import { expect, it } from "vitest";
import { browserLines } from "./text-lines";

const letters = (words: string) => Array.from(words).length;

// Each as Chrome sets it in a box this many letters wide.
it.each([
  ["New wall-mounted camera", 10, ["New wall-", "mounted ", "camera"]],
  ["one  two", 4, ["one  ", "two"]],
  ["abcdefghij kl", 4, ["abcd", "efgh", "ij ", "kl"]],
  ["高さは二メートル", 4, ["高さは二", "メートル"]],
  ["a\r\n\r\nb", 4, ["a", "", "b"]],
  ["", 4, [""]],
])("%j in %d letters", (words, width, lines) => {
  expect(browserLines(words, width, letters)).toEqual(lines);
});
