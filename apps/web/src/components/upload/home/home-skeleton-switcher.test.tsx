// @vitest-environment jsdom
// Walkthru 944 tester follow-up (Dec 8): Home's first load hid the Survey /
// Walkthru / Plot row above the menu, so the menu dropped by the row's height
// (31px) when the documents came in. The row now shows from the first paint.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorialSidebar } from "./home-sidebar";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

afterEach(cleanup);

it("keeps the app row on the first load, so the menu below never moves", () => {
  const { container, rerender } = render(
    <EditorialSidebar section="home" onChange={vi.fn()} templateCount={0} walkthroughCount={0} loading />,
  );
  const loadingRow = container.querySelector('[aria-label="Switch app"]');
  expect(loadingRow).not.toBeNull();
  expect(screen.getByRole("link", { name: "Survey" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Plot" })).toBeTruthy();
  const before = Array.from(container.querySelector("nav")!.children).map((child) => child.tagName + (child.getAttribute("aria-label") ?? ""));
  rerender(<EditorialSidebar section="home" onChange={vi.fn()} templateCount={2} walkthroughCount={3} />);
  const after = Array.from(container.querySelector("nav")!.children).map((child) => child.tagName + (child.getAttribute("aria-label") ?? ""));
  expect(after).toEqual(before);
});
