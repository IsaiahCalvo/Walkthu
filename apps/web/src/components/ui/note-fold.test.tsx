// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MOTION_MS } from "@/lib/motion";
import { NoteFold } from "./note-fold";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const words = (note: string) => <p role="alert">{note}</p>;

it("folds the words open, keeps them while they fold shut, then takes them away", () => {
  vi.useFakeTimers();
  const { rerender } = render(<NoteFold note={null}>{words}</NoteFold>);
  expect(screen.queryByRole("alert")).toBeNull();

  rerender(<NoteFold note="Could not open billing.">{words}</NoteFold>);
  const fold = screen.getByRole("alert").closest(".expander")!;
  expect(fold.hasAttribute("data-open")).toBe(true);

  rerender(<NoteFold note={null}>{words}</NoteFold>);
  expect(fold.hasAttribute("data-open")).toBe(false);
  expect(screen.getByText("Could not open billing.")).toBeTruthy();

  act(() => void vi.advanceTimersByTime(MOTION_MS.collapse + 10));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says new words in the same open fold", () => {
  const { rerender } = render(<NoteFold note="One.">{words}</NoteFold>);
  rerender(<NoteFold note="Two.">{words}</NoteFold>);
  expect(screen.getByRole("alert").textContent).toBe("Two.");
});
