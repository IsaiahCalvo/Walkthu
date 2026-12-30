// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ROWS_A_STEP, RowsInSteps } from "./rows-in-steps";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const list = (count: number) => Array.from({ length: count }, (_, at) => at);
const drawn = (container: HTMLElement) => container.querySelectorAll("[data-row]").length;
const row = (each: number) => <p key={each} data-row="">{each}</p>;

it("draws a long list a step at a time, holding the room of the rest, until all of it is there", () => {
  vi.useFakeTimers();
  const { container } = render(<div><RowsInSteps rows={list(200)} rowHeight={50}>{row}</RowsInSteps></div>);
  expect(drawn(container)).toBe(ROWS_A_STEP);
  expect((container.querySelector("[aria-hidden]") as HTMLElement).style.height).toBe(`${(200 - ROWS_A_STEP) * 50}px`);
  for (let step = 0; step < 4; step += 1) act(() => void vi.advanceTimersByTime(1));
  expect(drawn(container)).toBe(200);
  expect(container.querySelector("[aria-hidden]")).toBeNull();
});

it("keeps what it has drawn when the list is searched, and goes on when it grows", () => {
  vi.useFakeTimers();
  const view = render(<div><RowsInSteps rows={list(100)}>{row}</RowsInSteps></div>);
  act(() => void vi.advanceTimersByTime(1));
  view.rerender(<div><RowsInSteps rows={list(3)}>{row}</RowsInSteps></div>);
  expect(drawn(view.container)).toBe(3);
  view.rerender(<div><RowsInSteps rows={list(100)}>{row}</RowsInSteps></div>);
  expect(drawn(view.container)).toBe(100);
});
