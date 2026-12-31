// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SECOND_TRY_MS, TryAgainButton } from "./try-again-button";

const online = () => act(() => { window.dispatchEvent(new Event("online")); });
const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("TryAgainButton", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("tries by itself when the signal returns, once more after a moment, then waits for a press", () => {
    const again = vi.fn();
    render(<TryAgainButton onAgain={again} />);
    wait(60_000);
    expect(again).not.toHaveBeenCalled();
    online();
    expect(again).toHaveBeenCalledTimes(1);
    wait(SECOND_TRY_MS * 10);
    expect(again).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(again).toHaveBeenCalledTimes(3);
  });

  it("a box that fails again right after the return still gets its second try", () => {
    const again = vi.fn();
    const box = render(<TryAgainButton onAgain={again} />);
    online();
    box.unmount();
    wait(500);
    render(<TryAgainButton onAgain={again} />);
    wait(SECOND_TRY_MS);
    expect(again).toHaveBeenCalledTimes(2);
  });

  it("stops once the list has loaded", () => {
    const again = vi.fn();
    render(<TryAgainButton onAgain={again} />).unmount();
    online();
    wait(SECOND_TRY_MS * 10);
    expect(again).not.toHaveBeenCalled();
  });
});
