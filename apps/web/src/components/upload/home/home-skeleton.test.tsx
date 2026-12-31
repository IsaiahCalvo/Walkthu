// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpaRouterProvider } from "@/lib/web-runtime/navigation";
import { askedView, viewTaken } from "./early-pick";
import { HomeSkeleton } from "./home-skeleton";

afterEach(() => {
  cleanup();
  viewTaken();
  window.history.replaceState(null, "", "/");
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

  it.each([["projects", "Projects"], ["templates", "Templates"], ["library", "My library"], ["archive", "Archive"]])(
    "stands on the page you left: %s", (section, title) => {
      window.history.replaceState(null, "", `/?section=${section}`);
      render(<HomeSkeleton />);
      expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
      expect(screen.getByRole("navigation", { name: "Home navigation" }).querySelector('[aria-current="page"]')?.textContent).toBe(section === "library" ? "Library" : title);
    });

  it("takes a press on another page at once, in the address Home opens on", () => {
    render(<SpaRouterProvider><HomeSkeleton /></SpaRouterProvider>);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Projects" })));
    expect(window.location.search).toBe("?section=projects");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Projects");
    act(() => fireEvent.click(screen.getByRole("button", { name: "Documents" })));
    expect(window.location.search).toBe("");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Documents");
  });

  it("keeps a view of Documents pressed early for the list that comes", () => {
    const { container } = render(<HomeSkeleton />);
    act(() => fireEvent.click(screen.getByRole("button", { name: "Show document filters" })));
    act(() => fireEvent.click(container.querySelector('[data-home-view="shared-with-me"]')!));
    expect(container.querySelector('[data-home-view="shared-with-me"]')?.getAttribute("aria-current")).toBe("true");
    expect(askedView()).toBe("shared-with-me");
  });

  it("with no account the page is told, not the address", () => {
    const onSection = vi.fn();
    render(<HomeSkeleton page={{ section: "home", onSection }} />);
    fireEvent.click(screen.getByRole("button", { name: "Projects" }));
    expect(onSection).toHaveBeenCalledWith("projects");
    expect(window.location.search).toBe("");
  });

  it("says which page could not be read, and a press there asks again", () => {
    window.history.replaceState(null, "", "/?section=projects");
    const again = vi.fn();
    render(<HomeSkeleton onRetry={again} />);
    expect(screen.getByRole("alert").textContent).toBe("Couldn’t load your projects.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(again).toHaveBeenCalled();
  });
});
