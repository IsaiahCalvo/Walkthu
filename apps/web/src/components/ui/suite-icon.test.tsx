// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { iconPan } from "@/vendor/survey-look/suiteIcons";
import { SuiteIcon, suiteGlyph } from "./suite-icon";

afterEach(cleanup);

// A press on an icon whose shapes are swapped before the finger lifts gives no
// click: the X on a Node just placed took two taps.
describe("SuiteIcon", () => {
  it("keeps its shapes in place when the screen draws again", () => {
    const { container, rerender } = render(<SuiteIcon icon={{ ...iconPan }} size={16} />);
    const shape = container.querySelector("svg")!.firstElementChild;
    expect(shape).not.toBeNull();
    rerender(<SuiteIcon icon={{ ...iconPan }} size={20} />);
    expect(container.querySelector("svg")!.getAttribute("width")).toBe("20");
    expect(container.querySelector("svg")!.firstElementChild).toBe(shape);
  });

  it("does the same for the shapes alone", () => {
    const { container, rerender } = render(<svg>{suiteGlyph(iconPan)}</svg>);
    const shape = container.querySelector("g")!.firstElementChild;
    expect(shape).not.toBeNull();
    rerender(<svg className="again">{suiteGlyph(iconPan)}</svg>);
    expect(container.querySelector("g")!.firstElementChild).toBe(shape);
  });
});
