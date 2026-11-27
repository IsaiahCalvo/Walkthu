// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ColourCluster } from "./markup-style-controls";

afterEach(() => cleanup());

describe("ColourCluster", () => {
  it("opens the picker on Fill with a mark preview", () => {
    render(
      <ColourCluster
        tool="rect"
        color="#e11d48"
        opacity={1}
        fillColor="#fde68a"
        fillOpacity={1}
        hasFill
        swatch
        onChange={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Border and fill colors" }));
    expect(screen.getByTestId("color-picker-preview")).toBeTruthy();
    const fillTab = screen.getByRole("tab", { name: "Fill" });
    expect(fillTab.getAttribute("aria-selected")).toBe("true");
  });
});
