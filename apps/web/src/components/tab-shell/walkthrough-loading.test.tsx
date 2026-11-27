// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WalkthroughLoading } from "./walkthrough-loading";

afterEach(() => {
  cleanup();
});

describe("WalkthroughLoading (Survey's QuietLoading, KAL-850)", () => {
  it("keeps calm chrome with no pulse and shows Survey's grey bar over 'Opening <name>…'", () => {
    const { container } = render(<WalkthroughLoading name="West Wing Plan.pdf" />);

    expect(screen.getByText("Opening West Wing Plan…")).toBeTruthy();
    const progress = screen.getByTestId("walkthrough-loading-progress");
    expect(progress.getAttribute("role")).toBe("status");
    expect(progress.querySelector(".quiet-loading-bar")).toBeTruthy();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
