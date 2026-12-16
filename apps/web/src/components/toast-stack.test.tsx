// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleToastStack, StackedToast, toastStack } from "./toast-stack";

const globals = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
const templates = readFileSync(path.resolve(__dirname, "upload/templates-panel.tsx"), "utf8");

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

function Toast({ show, words }: { show: boolean; words: string | null }) {
  return (
    <StackedToast show={show}>
      <div role="status">{words}</div>
    </StackedToast>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("viewer toast stack (KAL-865)", () => {
  it("puts every toast in one stack so two never cover each other", () => {
    render(
      <>
        <Toast show words="Marks hidden" />
        <Toast show words="Imported PDF edit saved" />
      </>,
    );
    const rows = screen.getAllByRole("status").map((toast) => toast.parentElement!);
    expect(rows[0].parentElement).toBe(rows[1].parentElement);
    expect(rows[0].parentElement!.hasAttribute("data-toast-stack")).toBe(true);
  });

  it("keeps a leaving toast's last words on screen, inert, for the toast exit time", () => {
    const { rerender } = render(<Toast show words="Couldn't save" />);
    const card = screen.getByRole("status");
    expect(card.hasAttribute("data-toast-motion")).toBe(true);

    // The reason went away, and the words with it.
    rerender(<Toast show={false} words={null} />);
    expect(screen.queryByRole("status")).toBeNull();
    const leaving = document.querySelector<HTMLElement>("[data-toast-motion][data-leaving]");
    expect(leaving?.textContent).toBe("Couldn't save");
    expect(leaving?.getAttribute("aria-hidden")).toBe("true");
    expect(leaving?.hasAttribute("inert")).toBe(true);

    act(() => {
      vi.advanceTimersByTime(120);
    });
    expect(document.querySelector("[data-toast-motion]")).toBeNull();
  });

  it("glides the toasts that stay to their new row instead of jumping", () => {
    const host = toastStack();
    const row = document.createElement("div");
    host.appendChild(row);
    const animate = vi.fn();
    row.animate = animate as unknown as typeof row.animate;
    let top = 40;
    Object.defineProperty(row, "offsetTop", { get: () => top, configurable: true });
    settleToastStack(host);
    expect(animate).not.toHaveBeenCalled();

    // The toast under it went: this one drops 40px into its row.
    top = 80;
    settleToastStack(host);
    expect(animate).toHaveBeenCalledWith(
      [{ translate: "0 -40px" }, { translate: "0 0" }],
      { duration: 150, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
    );

    setReducedMotion(true);
    animate.mockClear();
    top = 20;
    settleToastStack(host);
    expect(animate).not.toHaveBeenCalled();
    row.remove();
  });

  it("leaves on the toast exit time, transform and opacity only", () => {
    expect(globals).toContain(
      "[data-toast-motion][data-leaving] {\n  animation: wt-toast-out var(--motion-toast-exit) var(--ease-in) forwards;\n  pointer-events: none;\n}",
    );
    // Survey's exit drops half the rise: 4px (motion.css, KAL-907 round 5).
    expect(globals).toMatch(/@keyframes wt-toast-out \{\s*to \{\s*opacity: 0;[\s\S]*?translate: 0 4px;\s*\}\s*\}/);
  });

  it("gives Templates no toast of its own: it uses Home's stack (KAL-931)", () => {
    expect(templates).toContain("useHomeToast()");
    expect(templates).toContain("{toast.node}");
    expect(templates).not.toMatch(/translate-y-2 opacity-0 duration-\[var\(--motion-toast-exit\)\]/);
  });
});
