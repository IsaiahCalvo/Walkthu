// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { liveSheetCover } from "./use-engine-navigation";

const at = (top: number, bottom: number, html = "<div></div>") => {
  const host = document.createElement("div");
  host.innerHTML = html;
  const el = host.firstElementChild as HTMLElement;
  (el.querySelector<HTMLElement>(".phone-sheet") ?? el).getBoundingClientRect = () => ({ top, bottom }) as DOMRect;
  document.body.append(el);
  return el;
};

// KAL-1018: a History line took you to its mark, and the History sheet stood over it.
describe("what a live phone sheet covers", () => {
  afterEach(() => document.body.replaceChildren());

  it("is the part of the view under the History sheet", () => {
    at(156, 594, '<div class="phone-sheet" data-page-live=""></div>');
    expect(liveSheetCover(at(100, 594))).toBe(438);
  });
  it("is nothing for a sheet that closes on a pick, or one in a tab behind", () => {
    at(156, 594, '<div class="phone-sheet"></div>');
    at(156, 594, '<div data-tab-behind=""><div class="phone-sheet" data-page-live=""></div></div>');
    expect(liveSheetCover(at(100, 594))).toBe(0);
  });
});
