// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ClearSearch } from "./clear-search";

afterEach(cleanup);

it("shows what was typed and ends the search", () => {
  const onClear = vi.fn();
  render(<ClearSearch query="  Camra " onClear={onClear} />);
  expect(screen.getByText("You searched for “Camra”.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(onClear).toHaveBeenCalledOnce();
});

it("shows nothing when nothing was typed", () => {
  const { container } = render(<ClearSearch query="  " onClear={() => {}} />);
  expect(container.innerHTML).toBe("");
});
