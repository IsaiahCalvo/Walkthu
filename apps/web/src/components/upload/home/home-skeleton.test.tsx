// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { HomeSkeleton } from "./home-skeleton";

afterEach(() => {
  cleanup();
});

describe("HomeSkeleton (Survey's HubLoading, KAL-850)", () => {
  it("shows the real menu and title with still rows shaped like the list", () => {
    const { container } = render(<HomeSkeleton />);
    expect(screen.getByRole("navigation", { name: "Home navigation" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Documents" })).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="home-skeleton-row"]')).toHaveLength(7);
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  it("keeps the menu counts' room with a grey bar but shows no number (Survey #2399)", () => {
    render(<HomeSkeleton />);
    const nav = screen.getByRole("navigation", { name: "Home navigation" });
    const counts = Array.from(nav.querySelectorAll("[data-count-pending]")) as HTMLElement[];
    expect(counts.length).toBeGreaterThan(0);
    for (const count of counts) {
      expect(count.getAttribute("aria-hidden")).toBe("true");
      expect(count.textContent).toBe("");
    }
  });
});
