// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSubRowExitGhost } from "./use-sub-row-exit-ghost";

const chromeCss = readFileSync(path.resolve(__dirname, "markup-chrome.css"), "utf8");

function Harness({ shown, enabled = true }: { shown: boolean; enabled?: boolean }) {
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  useSubRowExitGhost(row, shown, enabled);
  return (
    <div data-testid="slot">
      {shown ? (
        <div ref={setRow} data-testid="viewer-tool-subrow">
          <button type="button">Width</button>
        </div>
      ) : null}
    </div>
  );
}

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("phone tool settings row leaves by sliding up (KAL-865)", () => {
  it("lays the removed row back as an inert copy that the corner buttons no longer follow", () => {
    const { rerender } = render(<Harness shown />);
    rerender(<Harness shown={false} />);

    expect(screen.queryByTestId("viewer-tool-subrow")).toBeNull();
    const ghost = screen.getByTestId("slot").querySelector<HTMLElement>("[data-subrow-ghost]");
    expect(ghost).not.toBeNull();
    expect(ghost!.hasAttribute("inert")).toBe(true);
    expect(ghost!.getAttribute("aria-hidden")).toBe("true");
    expect(ghost!.style.position).toBe("absolute");
    expect(ghost!.textContent).toBe("Width");

    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.getByTestId("slot").querySelector("[data-subrow-ghost]")).toBeNull();
  });

  it("drops the copy when its own slide ends", () => {
    const { rerender } = render(<Harness shown />);
    rerender(<Harness shown={false} />);
    const ghost = screen.getByTestId("slot").querySelector<HTMLElement>("[data-subrow-ghost]")!;
    ghost.dispatchEvent(new Event("animationend", { bubbles: true }));
    expect(ghost.isConnected).toBe(false);
  });

  it("goes at once under Reduce motion, and where another exit runs", () => {
    setReducedMotion(true);
    const first = render(<Harness shown />);
    first.rerender(<Harness shown={false} />);
    expect(screen.getByTestId("slot").querySelector("[data-subrow-ghost]")).toBeNull();
    first.unmount();

    setReducedMotion(false);
    const second = render(<Harness shown enabled={false} />);
    second.rerender(<Harness shown={false} enabled={false} />);
    expect(screen.getByTestId("slot").querySelector("[data-subrow-ghost]")).toBeNull();
  });
});

describe("tool settings row entry (KAL-865)", () => {
  it("comes down 8px as it fades in on the desktop, and drops in from under the header on a phone", () => {
    expect(chromeCss).toContain(
      '[data-testid="viewer-tool-subrow"] {\n  animation: wt-subrow-in var(--motion-state) var(--ease-out);\n}',
    );
    expect(chromeCss).toMatch(/@keyframes wt-subrow-in \{\s*from \{ opacity: 0; translate: 0px -8px; clip-path: inset\(8px 0px 0px 0px\); \}/);
    expect(chromeCss).toMatch(/@keyframes wt-subrow-drop-in \{\s*from \{\s*translate: 0 -100%;\s*\}\s*\}/);
    expect(chromeCss).toMatch(/@keyframes wt-subrow-lift-out \{\s*to \{\s*translate: 0 -100%;\s*\}\s*\}/);
    const phone = chromeCss.match(/@media screen and \(max-device-width: 599px\) and \(pointer: coarse\), screen and \(max-device-height: 599px\) and \(pointer: coarse\), screen and \(max-device-width: 599px\) and \(hover: none\), screen and \(max-device-height: 599px\) and \(hover: none\), screen and \(max-device-width: 599px\) and \(any-pointer: coarse\) and \(max-device-aspect-ratio: 5\/9\), screen and \(max-device-height: 599px\) and \(any-pointer: coarse\) and \(min-device-aspect-ratio: 9\/5\) \{\n {2}\[data-testid="viewer-tool-subrow"\][\s\S]*?\n\}/)?.[0] ?? "";
    expect(phone).toContain("animation: wt-subrow-drop-in var(--motion-panel) var(--ease-out);");
    expect(phone).toContain("animation: wt-subrow-lift-out var(--motion-panel) var(--ease-out) forwards;");
  });

  it("moves the corner buttons with the live row only, on the same panel time", () => {
    expect(chromeCss).toContain(
      ':has([data-testid="viewer-tool-subrow-slot"] > [data-testid="viewer-tool-subrow"])',
    );
    expect(chromeCss).not.toContain('[data-testid="viewer-tool-subrow-slot"]:not(:empty)');
  });
});
