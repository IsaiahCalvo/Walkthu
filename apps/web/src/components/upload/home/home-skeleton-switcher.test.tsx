// @vitest-environment jsdom
// KAL-917 (Isaiah, Dec 8): no Survey / Walkthru / Plot app tabs in any app.
// The menu below the name keeps its place between the first load and the
// loaded list (Walkthru 944).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorialSidebar } from "./home-sidebar";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

afterEach(cleanup);

it("has no app tabs, and the menu keeps its place from the first load", () => {
  const { container, rerender } = render(
    <EditorialSidebar section="home" onChange={vi.fn()} templateCount={0} walkthroughCount={0} loading />,
  );
  expect(container.querySelector('[aria-label="Switch app"]')).toBeNull();
  expect(screen.queryByRole("link", { name: "Survey" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Plot" })).toBeNull();
  const before = Array.from(container.querySelector("nav")!.children).map((child) => child.tagName + (child.getAttribute("aria-label") ?? ""));
  rerender(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={2} walkthroughCount={3} />);
  const after = Array.from(container.querySelector("nav")!.children).map((child) => child.tagName + (child.getAttribute("aria-label") ?? ""));
  expect(after).toEqual(before);
});
