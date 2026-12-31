// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACCOUNT_NEEDED_EVENT } from "@/lib/device-walkthrough/account-needed";
import { clearDeviceWalkthroughsForTests, markDeviceWalkthrough } from "@/lib/device-walkthrough/registry";
import { KEPT_TAKE_REFRESH_MS, NativeShellRecordingToggle } from "./native-shell-recording-toggle";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => { throw new Error("no network in tests"); } }));

type ShellTestWindow = Window & {
  __walkthruNativeShell?: unknown;
  ReactNativeWebView?: { postMessage(m: string): void };
};

let posted: unknown[] = [];

function fromPhone(detail: unknown) {
  act(() => {
    window.dispatchEvent(new CustomEvent("walkthru-native-shell", { detail }));
  });
}

beforeEach(() => {
  posted = [];
  const win = window as ShellTestWindow;
  win.__walkthruNativeShell = { v: 1, session: null, recording: true };
  win.ReactNativeWebView = { postMessage: (m) => posted.push(JSON.parse(m)) };
});

afterEach(() => {
  cleanup();
  const win = window as ShellTestWindow;
  delete win.__walkthruNativeShell;
  delete win.ReactNativeWebView;
});

describe("recording inside Walkthru's phone app", () => {
  it("pauses and goes on where the phone app can, and leaves the pauses out of the time", () => {
    render(<NativeShellRecordingToggle walkthroughId="w1" />);
    const now = Date.now();
    const state = { v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: now - 60_000, canPause: true };
    fromPhone({ ...state, pausedAtMs: null, pausedMs: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(posted.at(-1)).toEqual({ v: 1, type: "record", action: "pause", walkthroughId: "w1" });
    // Paused 20 seconds ago, after an earlier pause of 10.
    fromPhone({ ...state, pausedAtMs: now - 20_000, pausedMs: 10_000 });
    expect(screen.getByLabelText("Elapsed recording time").textContent).toBe("0:30");
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(posted.at(-1)).toEqual({ v: 1, type: "record", action: "resume", walkthroughId: "w1" });
    fromPhone({ v: 1, type: "record-result", action: "resume", walkthroughId: "w1", ok: false, message: "The recording could not go on." });
    expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("could not go on"))).toBe(true);
  });

  it("asks an older phone app to record, then shows End with no Pause", () => {
    render(<NativeShellRecordingToggle walkthroughId="w1" />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(posted).toEqual([{ v: 1, type: "record", action: "start", walkthroughId: "w1" }]);

    fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: Date.now() - 5000 });
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(posted[1]).toEqual({ v: 1, type: "record", action: "show-stop", walkthroughId: "w1" });
    fireEvent.click(screen.getByRole("button", { name: "End recording" }));
    expect(posted[2]).toEqual({ v: 1, type: "record", action: "stop", walkthroughId: "w1" });
  });

  it("asks for an account before it records over a file kept on this device", () => {
    markDeviceWalkthrough("w1");
    const asked = vi.fn();
    window.addEventListener(ACCOUNT_NEEDED_EVENT, asked);
    try {
      render(<NativeShellRecordingToggle walkthroughId="w1" />);
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      expect(asked).toHaveBeenCalledOnce();
      expect(posted).toEqual([]);
    } finally {
      window.removeEventListener(ACCOUNT_NEEDED_EVENT, asked);
      clearDeviceWalkthroughsForTests();
    }
  });

  it("says so when a long take has almost filled its file (KAL-980)", () => {
    vi.useFakeTimers();
    try {
      render(<NativeShellRecordingToggle walkthroughId="w1" />);
      const minutesAgo = (m: number) => Date.now() - m * 60_000;
      fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: minutesAgo(80) });
      act(() => vi.advanceTimersByTime(300));
      expect(screen.queryByText(/almost as long as one file can hold/)).toBeNull();
      // Move the clock, not the ticks: 20 minutes of one-second draws takes too long on a busy runner.
      vi.setSystemTime(Date.now() + 20 * 60_000);
      act(() => vi.advanceTimersByTime(1_000));
      expect(screen.getAllByText(/almost as long as one file can hold/).length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("looks for the kept take after Stop and hands it to Audio once it lands", async () => {
    vi.useFakeTimers();
    try {
      const take = { id: "r9", duration_ms: 21000, storage_path: "w1/r9.m4a", started_at: "2026-12-22T01:02:26Z", ended_at: "2026-12-22T01:02:48Z", paused_at: null, paused_duration_ms: 0 };
      let landed = false;
      const findTakes = vi.fn(async () => (landed ? [take] : []));
      const completed = vi.fn();
      render(<NativeShellRecordingToggle walkthroughId="w1" onRecordingCompleted={completed} findTakes={findTakes} />);
      fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: 1_000_000 });
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: true, message: null });
      expect(findTakes).not.toHaveBeenCalled();
      await act(async () => { await vi.advanceTimersByTimeAsync(KEPT_TAKE_REFRESH_MS[0]); });
      expect(findTakes).toHaveBeenCalledWith("w1", 1_000_000);
      expect(completed).not.toHaveBeenCalled();
      landed = true;
      await act(async () => { await vi.advanceTimersByTimeAsync(KEPT_TAKE_REFRESH_MS[1] - KEPT_TAKE_REFRESH_MS[0]); });
      expect(completed).toHaveBeenCalledWith(take);
      // Found: it stops looking, and never hands the same take over twice.
      const calls = findTakes.mock.calls.length;
      await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
      expect(findTakes.mock.calls.length).toBe(calls);
      expect(completed).toHaveBeenCalledTimes(1);
      // Another walk's Stop, or a failed one, looks for nothing.
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w2", ok: true, message: null });
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: false, message: "No." });
      await act(async () => { await vi.advanceTimersByTimeAsync(120000); });
      expect(findTakes.mock.calls.length).toBe(calls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says why the phone couldn't start", () => {
    render(<NativeShellRecordingToggle walkthroughId="w1" />);
    fromPhone({ v: 1, type: "record-result", action: "start", walkthroughId: "w1", ok: false, message: "Microphone access is off." });
    expect(screen.getAllByRole("alert").some((a) => a.textContent?.includes("Microphone access is off."))).toBe(true);
  });

  it("shows another walk's take as recording elsewhere, not as this walk's", () => {
    render(<NativeShellRecordingToggle walkthroughId="w1" />);
    fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w2", startedAtMs: Date.now() });
    expect(screen.queryByRole("button", { name: "End recording" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("tells the phone when its Stop leaves the screen, so the phone shows its own", () => {
    const view = render(<NativeShellRecordingToggle walkthroughId="w1" />);
    fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: Date.now() });
    view.unmount();
    expect(posted).toEqual([
      { v: 1, type: "record", action: "show-stop", walkthroughId: "w1" },
      { v: 1, type: "record", action: "hide-stop", walkthroughId: "w1" },
    ]);
  });
});
