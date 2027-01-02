// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reportBrowserCrash } from "@/lib/browser-crash-report";
import { CRASH_LOG_MAX, readCrashReports } from "@/lib/crash-log";
import { openSettings, settingRow } from "@/test/open-settings";

const send = vi.fn(async () => ({}));
const client = { rpc: send };
const crash = (words: string) => reportBrowserCrash(client, "error", new Error(words));

beforeEach(() => {
  window.localStorage.clear();
  send.mockClear();
});
afterEach(cleanup);

describe("Send usage statistics", () => {
  it("is on until turned off, and off stops the notes Walkthru sends", async () => {
    openSettings("privacy");
    const row = screen.getByRole("switch", { name: "Send usage statistics" });
    expect(row.getAttribute("aria-checked")).toBe("true");
    crash("sent one");
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);

    fireEvent.click(row);
    expect(row.getAttribute("aria-checked")).toBe("false");
    crash("kept one");
    await Promise.resolve();
    await Promise.resolve();
    expect(send).toHaveBeenCalledTimes(1);
    // Still kept here, so the person can copy it to us.
    expect(readCrashReports().map((one) => one.message)).toEqual(["sent one", "kept one"]);

    cleanup();
    openSettings("privacy");
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });
});

describe("Crash reports", () => {
  const note = () => settingRow("crash-reports").querySelector("[role=status]")!;

  it("says so when there is nothing", () => {
    openSettings("help");
    expect(settingRow("crash-reports").textContent).toContain("None on this device");
    expect(settingRow("crash-reports").querySelector("button")).toBeNull();
  });

  it("lists the newest first, copies them, and clears", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    crash("first");
    openSettings("help");
    act(() => crash("second"));
    const rows = screen.getAllByRole("listitem");
    expect(rows[0].textContent).toContain("second");
    expect(rows[1].textContent).toContain("first");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy" })));
    expect(writeText.mock.calls[0][0]).toMatch(/^#1 [\s\S]*What: second[\s\S]*#2 [\s\S]*What: first/);
    expect(note().textContent).toBe("Copied.");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(note().textContent).toBe("Cleared.");
    expect(readCrashReports()).toEqual([]);
  });

  it("keeps the last 20, and counts the same crash again", () => {
    for (let at = 0; at < CRASH_LOG_MAX + 3; at += 1) crash(`crash ${at}`);
    crash(`crash ${CRASH_LOG_MAX + 2}`);
    const kept = readCrashReports();
    expect(kept).toHaveLength(CRASH_LOG_MAX);
    expect(kept.at(-1)?.count).toBe(2);
  });
});
