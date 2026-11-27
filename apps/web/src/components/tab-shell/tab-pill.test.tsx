// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { installTooltipHost, TOOLTIP_DELAY_MS } from "@/lib/tooltip-host";
import { TabPill } from "./tab-pill";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("shows the full name of a short tab and closes it on middle click without activating", () => {
  vi.useFakeTimers();
  const stop = installTooltipHost();
  try {
    const onActivate = vi.fn();
    const onClose = vi.fn();
    render(
      <TabPill
        tab={{ kind: "walkthrough", walkthroughId: "plan", name: "Plan" }}
        isActive={false}
        onActivate={onActivate}
        onClose={onClose}
      />,
    );
    const label = screen.getByText("Plan");
    const over = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(over, "pointerType", { value: "mouse" });
    fireEvent(label, over);
    vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
    expect(
      document.querySelector('.app-tooltip[data-open="true"]')?.textContent,
    ).toBe("Plan");
    fireEvent(label, new MouseEvent("auxclick", { bubbles: true, button: 1 }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onActivate).not.toHaveBeenCalled();
  } finally {
    stop();
  }
});

it("gives the walk-tab close button a 44px touch target on phone and coarse-pointer devices (#405)", () => {
  render(
    <TabPill
      tab={{ kind: "walkthrough", walkthroughId: "plan", name: "Pass53" }}
      isActive={true}
      onActivate={vi.fn()}
      onClose={vi.fn()}
    />,
  );
  const closeButton = screen.getByRole("button", { name: "Close Pass53" });
  expect(closeButton.className).toContain("pointer-coarse:h-11");
  expect(closeButton.className).toContain("pointer-coarse:w-11");
  expect(closeButton.className).toContain("pointer-coarse:min-h-[44px]");
  expect(closeButton.className).toContain("pointer-coarse:min-w-[44px]");
  expect(closeButton.className).toContain("max-md:h-11");
  expect(closeButton.className).toContain("max-md:w-11");
  expect(closeButton.className).toContain("max-md:min-h-[44px]");
  expect(closeButton.className).toContain("max-md:min-w-[44px]");
});
