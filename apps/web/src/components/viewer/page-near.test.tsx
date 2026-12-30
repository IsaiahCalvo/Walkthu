// @vitest-environment jsdom

import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageElement, tellPageNear, usePageNear } from "./page-near";

function Shown() {
  return <output>{String(usePageNear())}</output>;
}

describe("usePageNear", () => {
  it("counts a page as near until it is measured, then follows the measure", () => {
    const page = document.createElement("div");
    const { container } = render(<PageElement.Provider value={page}><Shown /></PageElement.Provider>);
    expect(container.textContent).toBe("true");
    act(() => tellPageNear(page, false));
    expect(container.textContent).toBe("false");
    expect(page.hasAttribute("data-page-far")).toBe(true);
    act(() => tellPageNear(page, true));
    expect(page.hasAttribute("data-page-far")).toBe(false);
    expect(container.textContent).toBe("true");
  });

  it("is near where no page is known", () => {
    expect(render(<Shown />).container.textContent).toBe("true");
  });
});
