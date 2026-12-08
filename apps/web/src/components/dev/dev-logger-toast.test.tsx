// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOTION_MS } from "@/lib/motion";
import DevLogger from "./dev-logger";

const realFetch = window.fetch;

beforeEach(() => {
  // Only the toast's own timers are faked: reading the save response needs
  // the real event loop.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  // jsdom has no <dialog> methods.
  HTMLDialogElement.prototype.show ??= function show(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
  window.fetch = vi.fn(async () =>
    new Response(JSON.stringify({ ok: true, files: [], dir: "2026-12-02T10-00-00-000" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  ) as typeof fetch;
});

afterEach(() => {
  cleanup();
  window.fetch = realFetch;
  vi.useRealTimers();
});

describe("the debug log toast leaves on the toast exit time (KAL-865)", () => {
  it("rises in, then sinks and fades with its last words before it closes", async () => {
    render(<DevLogger />);
    const toast = screen.getByTestId("dev-logger-toast") as HTMLDialogElement;
    const toastOpen = () => toast.hasAttribute("open");
    expect(toast.hasAttribute("data-toast-motion")).toBe(true);
    // The hotkey ignores a press within a second of the page's start.
    vi.spyOn(performance, "now").mockReturnValue(60_000);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "L", ctrlKey: true, shiftKey: true, bubbles: true }));
      for (let i = 0; i < 20 && !toastOpen(); i += 1) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    });
    expect(toast.hasAttribute("open")).toBe(true);
    expect(toast.textContent).toContain("/Logs/2026-12-02T10-00-00-000/");

    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(toast.hasAttribute("data-leaving")).toBe(true);
    expect(toast.hasAttribute("open")).toBe(true);
    expect(toast.textContent).toContain("/Logs/2026-12-02T10-00-00-000/");

    act(() => {
      vi.advanceTimersByTime(MOTION_MS.toastExit);
    });
    expect(toast.hasAttribute("data-leaving")).toBe(false);
    expect(toast.hasAttribute("open")).toBe(false);
  });
});
