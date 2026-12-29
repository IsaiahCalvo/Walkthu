// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { createPortal } from "react-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLeaveFieldForPlan } from "./leave-field-for-plan";

function Viewer() {
  const plan = useRef<HTMLDivElement | null>(null);
  useLeaveFieldForPlan(plan);
  return (
    <>
      <input aria-label="Notes" />
      <div ref={plan}>
        <div data-testid="page" />
        <input aria-label="Text on the plan" />
        {createPortal(<button>Card</button>, document.body)}
      </div>
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  render(<Viewer />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const focus = (name: string) => {
  const field = screen.getByLabelText(name);
  act(() => field.focus());
  return field;
};

it("a mouse press on the plan takes the keys from a panel's field at once", () => {
  const notes = focus("Notes");
  fireEvent.pointerDown(screen.getByTestId("page"), { pointerType: "mouse" });
  expect(document.activeElement).not.toBe(notes);
});

it("a finger lets go of the field once its tap has landed", () => {
  const notes = focus("Notes");
  const down = new Event("pointerdown", { bubbles: true }) as Event & { pointerType: string };
  down.pointerType = "touch";
  fireEvent(screen.getByTestId("page"), down);
  expect(document.activeElement).toBe(notes);
  fireEvent.pointerUp(screen.getByTestId("page"));
  act(() => void vi.advanceTimersByTime(400));
  expect(document.activeElement).not.toBe(notes);
});

it("leaves a box on the plan, and a press on a card that stands elsewhere, alone", () => {
  const text = focus("Text on the plan");
  fireEvent.pointerDown(screen.getByTestId("page"), { pointerType: "mouse" });
  expect(document.activeElement).toBe(text);
  const notes = focus("Notes");
  fireEvent.pointerDown(screen.getByText("Card"), { pointerType: "mouse" });
  expect(document.activeElement).toBe(notes);
});
