// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { WalkthroughLoading } from "./walkthrough-loading";

afterEach(() => {
  cleanup();
});

describe("WalkthroughLoading (#445)", () => {
  it("keeps calm toolbar/rail chrome without skeleton pulses and shows a centered progress bar", () => {
    const { container } = render(<WalkthroughLoading name="West Wing Plan" />);

    expect(screen.getByRole("progressbar", { name: "Opening West Wing Plan, page 1" })).toBeTruthy();
    expect(screen.getByText("Opening West Wing Plan, page 1…")).toBeTruthy();
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });
});
