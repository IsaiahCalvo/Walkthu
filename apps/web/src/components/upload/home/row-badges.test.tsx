// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LockedBadge, OfflineBadge } from "./row-badges";

afterEach(cleanup);

it("a locked row says so, with its label", () => {
  const { rerender } = render(<LockedBadge lock={{ label: "Issued" } as never} className="" />);
  expect(screen.getByRole("img", { name: "Locked: Issued" })).toBeInTheDocument();
  rerender(<LockedBadge lock={{ label: null } as never} className="" />);
  expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument();
});

it("a kept row says it is available offline", () => {
  render(<OfflineBadge className="" />);
  expect(screen.getByRole("img", { name: "Available offline" })).toBeInTheDocument();
});
