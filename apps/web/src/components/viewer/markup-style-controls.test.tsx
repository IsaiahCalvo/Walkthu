// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColourCluster } from "./markup-style-controls";

afterEach(() => {
  cleanup();
});

describe("ColourCluster (#444)", () => {
  it("opens on the Fill tab and renders a live preview card above the color picker for shapes", () => {
    const onChange = vi.fn();
    render(
      <ColourCluster
        tool="rect"
        color="#ef4444"
        opacity={1}
        fillColor="none"
        fillOpacity={1}
        hasFill
        swatch
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Border and fill colors" }));

    const fillTab = screen.getByRole("tab", { name: "Fill" });
    const borderTab = screen.getByRole("tab", { name: "Border" });
    expect(fillTab.getAttribute("aria-selected")).toBe("true");
    expect(borderTab.getAttribute("aria-selected")).toBe("false");

    const preview = document.querySelector<HTMLElement>("[data-tool-style-preview='shape']");
    expect(preview).toBeTruthy();
    const rect = preview!.querySelector("rect");
    expect(rect?.getAttribute("stroke")).toBe("#ef4444");
  });
});
