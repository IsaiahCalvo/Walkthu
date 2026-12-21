// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEPT_TAKE_REFRESH_MS, NativeShellRecordingToggle } from "./native-shell-recording-toggle";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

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
  refresh.mockClear();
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
  it("asks the phone to record, then shows Stop with no Pause", () => {
    render(<NativeShellRecordingToggle walkthroughId="w1" />);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(posted).toEqual([{ v: 1, type: "record", action: "start", walkthroughId: "w1" }]);

    fromPhone({ v: 1, type: "record-state", phase: "recording", walkthroughId: "w1", startedAtMs: Date.now() - 5000 });
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(posted[1]).toEqual({ v: 1, type: "record", action: "show-stop", walkthroughId: "w1" });
    fireEvent.click(screen.getByRole("button", { name: "Stop Walkthrough" }));
    expect(posted[2]).toEqual({ v: 1, type: "record", action: "stop", walkthroughId: "w1" });
  });

  it("reloads the walk's data after Stop until the phone's upload can land", () => {
    vi.useFakeTimers();
    try {
      render(<NativeShellRecordingToggle walkthroughId="w1" />);
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: true, message: null });
      expect(refresh).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(KEPT_TAKE_REFRESH_MS[0]));
      expect(refresh).toHaveBeenCalledTimes(1);
      act(() => vi.advanceTimersByTime(KEPT_TAKE_REFRESH_MS[KEPT_TAKE_REFRESH_MS.length - 1]));
      expect(refresh).toHaveBeenCalledTimes(KEPT_TAKE_REFRESH_MS.length);
      // Another walk's Stop, or a failed one, reloads nothing.
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w2", ok: true, message: null });
      fromPhone({ v: 1, type: "record-result", action: "stop", walkthroughId: "w1", ok: false, message: "No." });
      act(() => vi.advanceTimersByTime(120000));
      expect(refresh).toHaveBeenCalledTimes(KEPT_TAKE_REFRESH_MS.length);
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
    expect(screen.queryByRole("button", { name: "Stop Walkthrough" })).toBeNull();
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
