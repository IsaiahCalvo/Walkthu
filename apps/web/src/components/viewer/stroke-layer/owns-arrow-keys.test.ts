// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { ownsArrowKeys } from "./mark-keys";

afterEach(() => {
  document.body.innerHTML = "";
});

const button = (html: string) => {
  document.body.innerHTML = html;
  return document.querySelector("button");
};

describe("who the arrow keys belong to", () => {
  it("leaves them to the pick after a press on the bar over it, as in Survey", () => {
    expect(ownsArrowKeys(button('<div role="toolbar" data-selection-quick-bar=""><button>Duplicate</button></div>'))).toBe(false);
  });

  it("keeps them in a card or menu opened from the bar", () => {
    expect(
      ownsArrowKeys(button('<div role="toolbar" data-selection-quick-bar=""><div role="menu"><button>Arial</button></div></div>')),
    ).toBe(true);
    expect(ownsArrowKeys(button('<div role="dialog"><button>Red</button></div>'))).toBe(true);
  });

  it("keeps them in any other toolbar", () => {
    expect(ownsArrowKeys(button('<div role="toolbar"><button>Pen</button></div>'))).toBe(true);
    expect(ownsArrowKeys(document.body)).toBe(false);
  });
});
