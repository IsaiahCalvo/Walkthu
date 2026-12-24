// @vitest-environment jsdom
// Walkthru #962 (tester on 956, also on master): Home's account menu is 270px
// wide and the side column 168px, and the Documents panel drew over the
// part of the menu past the column's edge. The column is sticky, which makes
// it its own layer, so the menu's own z-index could not lift it out. The
// column now sits above the panel beside it, so the menu shows whole.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EditorialSidebar } from "./home-sidebar";

vi.mock("@/app/auth/actions", () => ({ signOutAction: vi.fn() }));

afterEach(cleanup);

it("lifts the side column above the panel beside it, so its account menu shows whole", () => {
  render(
    <EditorialSidebar
      section="home"
      onChange={vi.fn()}
      templateCount={0}
      walkthroughCount={0}
      user={{ id: "u1", email: "a@example.com", displayName: "Ada", accountPlan: "free" } as never}
    />,
  );
  const nav = screen.getByRole("navigation", { name: "Home navigation" });
  const classes = nav.className.split(/\s+/);
  expect(classes).toContain("sticky");
  expect(classes).toContain("z-10");
  fireEvent.click(screen.getByRole("button", { name: "Open account menu" }));
  // Survey's 270px card (globals.css .home-account-menu, KAL-907 round 5).
  const menu = screen.getByTestId("account-menu");
  expect(menu.className).toContain("home-account-menu");
  // The menu is wider than the column, so it must not be cut by it either.
  expect(classes).not.toContain("overflow-hidden");
  expect(nav.className).toContain("w-[168px]");
});
