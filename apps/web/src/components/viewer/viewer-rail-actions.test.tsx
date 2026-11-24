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
  it("picks a page grid size in Nightly and draws it on every page", async () => {
    render(
      <ViewerRailActions />,
    );
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Fine/ }));
    expect(document.documentElement.dataset.pageGrid).toBe("on");
    expect(window.localStorage.getItem("walkthrough.pageGrid")).toBe("fine");
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(
      screen.getByRole("menuitemradio", { name: /Fine/ }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "No grid" }));
    expect(document.documentElement.dataset.pageGrid).toBeUndefined();
  });
});
