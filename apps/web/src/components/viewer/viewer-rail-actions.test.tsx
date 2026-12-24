// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewerRailActions } from "./viewer-rail-actions";

vi.mock("@/lib/release-channel", () => ({
  isWebFeatureOn: (key: string) => key === "page-grid",
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.pageGrid;
});

describe("ViewerRailActions", () => {
  it("opens Survey's Page grid card and draws the grid on every page", async () => {
    render(
      <ViewerRailActions />,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("switch", { name: "Show grid" }));
    fireEvent.click(screen.getByRole("radio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    expect(document.documentElement.style.getPropertyValue("--page-grid-base-pt")).toBe("18");
    expect(screen.getByRole("radio", { name: /Fine/ }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("switch", { name: "Show grid" }));
    expect(document.documentElement.dataset.pageGrid).toBeUndefined();
  });
});
