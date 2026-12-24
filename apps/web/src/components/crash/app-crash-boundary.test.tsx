// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const report = vi.hoisted(() => vi.fn());
vi.mock("@/lib/browser-crash-report", () => ({ reportBrowserCrash: report }));
vi.mock("@/lib/lazy-browser-supabase", () => ({ lazyBrowserSupabase: vi.fn() }));

import { AppCrashBoundary } from "./app-crash-boundary";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Broken(): ReactNode {
  throw new Error("boom");
}

describe("AppCrashBoundary (KAL-1003)", () => {
  it("shows a screen instead of a blank page, with the code the report carries", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });

    render(
      <AppCrashBoundary>
        <Broken />
      </AppCrashBoundary>,
    );

    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("our fault, not yours");
    expect(alert.textContent).not.toContain("boom");
    const code = alert.querySelector("[data-crash-code]")!.textContent!;
    expect(report.mock.calls[0]!.at(-1)).toBe(code);

    fireEvent.click(screen.getByRole("button", { name: "Copy code" }));
    expect(writeText).toHaveBeenCalledWith(code);
    await waitFor(() => screen.getByRole("button", { name: "Copied" }));
  });

  it("leaves a working app alone", () => {
    render(<AppCrashBoundary>fine</AppCrashBoundary>);
    expect(screen.getByText("fine")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
