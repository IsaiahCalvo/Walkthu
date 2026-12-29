// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { dropKeptWords, keepWords, keptWordsKey, readKeptWords } from "./kept-words";

describe("words typed and not sent", () => {
  beforeEach(() => window.localStorage.clear());
  const key = keptWordsKey("ana", "walk-1", "new");

  it("come back with the people they name and their spot on the page", () => {
    const place = { floorId: "f", pageIndex: 2, x: 0.4, y: 0.6 };
    keepWords(key, { text: "Check this door", mentions: ["ben"], place });
    expect(readKeptWords(key)).toMatchObject({ text: "Check this door", mentions: ["ben"], place });
  });

  it("belong to one person, one walk and one box", () => {
    keepWords(key, { text: "Check this door" });
    expect(readKeptWords(keptWordsKey("ben", "walk-1", "new"))).toBeNull();
    expect(readKeptWords(keptWordsKey("ana", "walk-2", "new"))).toBeNull();
    expect(readKeptWords(keptWordsKey("ana", "walk-1", "reply-7"))).toBeNull();
  });

  it("are forgotten when sent, when emptied, and after 30 days", () => {
    keepWords(key, { text: "one" });
    dropKeptWords(key);
    expect(readKeptWords(key)).toBeNull();
    keepWords(key, { text: "two" });
    keepWords(key, { text: "  " });
    expect(readKeptWords(key)).toBeNull();
    keepWords(key, { text: "three" }, 0);
    expect(readKeptWords(key)).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
