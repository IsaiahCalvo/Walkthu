// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PopupTabStrip } from "./popup-tab-strip";

describe("PopupTabStrip", () => {
  afterEach(() => {
    cleanup();
  });

  it("marks the active tab and reports tab clicks", () => {
    const onSelectTab = vi.fn();

    render(<PopupTabStrip activeTab="audio" onSelectTab={onSelectTab} />);

    expect(screen.getByRole("tab", { name: "Notes" }).getAttribute("aria-selected")).toBe(
      "false",
    );
    expect(screen.getByRole("tab", { name: "Audio" }).getAttribute("aria-selected")).toBe(
      "true",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Media" }));

    expect(onSelectTab).toHaveBeenCalledWith("media");
  });
});
