// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { swallowTrailingClicks, TRAILING_CLICK_MS } from "./swallow-trailing-clicks";

describe("swallowTrailingClicks (#513)", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("drops the second click of a double-click, then lets clicks through again", () => {
    vi.useFakeTimers();
    const card = document.createElement("button");
    document.body.append(card);
    const opened = vi.fn();
    card.addEventListener("click", opened);

    const secondClick = () =>
      card.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));

    swallowTrailingClicks();
    secondClick();
    expect(opened).not.toHaveBeenCalled();
    // A fresh single click still goes through at once.
    card.click();
    expect(opened).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(TRAILING_CLICK_MS + 1);
    secondClick();
    expect(opened).toHaveBeenCalledTimes(2);
  });
});
