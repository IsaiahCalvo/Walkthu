// @vitest-environment jsdom
// KAL-948 review: on a phone the one-row header has no room for Recording,
// so it stands in the bottom dock's right place (KAL-1080). The state of a
// take stays in view and Pause and Stop stay in reach.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { RecordingDockControl } from "./recording-dock-control";
import { RecordingToggle } from "./recording-toggle";
import { publishPhoneDockRecordPlace, resetPhoneDockStore } from "./phone-dock-store";

vi.mock("@/app/actions/audio-actions", () => ({
  startWalkthroughRecordingAction: vi.fn(),
  endWalkthroughRecordingAction: vi.fn(),
  pauseWalkthroughRecordingAction: vi.fn(),
  resumeWalkthroughRecordingAction: vi.fn(),
}));
vi.mock("@/lib/walkthrough-audio", () => ({
  sendRecordingStoppedNote: vi.fn(),
  startWalkthroughRecorder: vi.fn(),
  uploadWalkthroughRecording: vi.fn(),
}));
vi.mock("@/lib/pending-recordings", () => ({
  flushPendingRecordings: vi.fn(async () => []),
  keepPendingRecording: vi.fn(),
  PENDING_RECORDINGS_RETRY_EVENT: "retry",
  pendingRecordingFileName: vi.fn(),
  saveRecordingToDevice: vi.fn(),
}));

afterEach(() => {
  cleanup();
  resetBackLayersForTests();
  resetPhoneDockStore();
});

function setup(overrides: Partial<Parameters<typeof RecordingDockControl>[0]> = {}) {
  const props = {
    isRecording: false,
    isPaused: false,
    displayedLevel: 0.4,
    elapsedMs: 83_000,
    isPending: false,
    isUploading: false,
    onStart: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onStop: vi.fn(),
    ...overrides,
  };
  render(<RecordingDockControl {...props} />);
  return props;
}

const control = () => screen.getByTestId("dock-recording");

describe("Recording on the phone dock", () => {
  it("at rest is the native Record pill, and a tap starts a take", () => {
    const props = setup();
    expect(control().getAttribute("aria-label")).toBe("Start recording");
    expect(control().textContent).toBe("Record");
    expect(control().dataset.state).toBe("idle");
    expect(control().hasAttribute("aria-haspopup")).toBe(false);
    fireEvent.click(control());
    expect(props.onStart).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("dock-recording-menu")).toBeNull();
  });

  it("shows a running take's level and time, and its stack holds End over Pause", async () => {
    const props = setup({ isRecording: true });
    expect(control().dataset.state).toBe("recording");
    expect(control().textContent).toBe("1:23");
    expect(control().getAttribute("aria-haspopup")).toBe("menu");
    expect(control().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(control());
    const menu = screen.getByRole("menu", { name: "Recording" });
    expect(control().getAttribute("aria-expanded")).toBe("true");
    // No wider than the pill, so End is short on screen and whole by name.
    expect(menu.textContent).toBe("EndPause");
    expect(menu.getAttribute("aria-orientation")).toBe("vertical");
    fireEvent.keyDown(within(menu).getByRole("menuitem", { name: "End recording" }), { key: "ArrowDown" });
    expect(document.activeElement?.textContent).toBe("Pause");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Pause" }));
    expect(props.onPause).toHaveBeenCalledTimes(1);
    expect(props.onStart).not.toHaveBeenCalled();
    fireEvent.click(control());
    fireEvent.click(within(screen.getByRole("menu", { name: "Recording" })).getByRole("menuitem", { name: "End recording" }));
    expect(props.onStop).toHaveBeenCalledTimes(1);
  });

  it("offers Resume while paused", () => {
    const props = setup({ isRecording: true, isPaused: true });
    expect(control().dataset.state).toBe("paused");
    expect(control().getAttribute("aria-label")).toBe("Recording paused. Resume or end");
    fireEvent.click(control());
    fireEvent.click(screen.getByRole("menuitem", { name: "Resume" }));
    expect(props.onResume).toHaveBeenCalledTimes(1);
  });

  it("folds its buttons back into the bar as they were, on a pick or a second press", () => {
    vi.useFakeTimers();
    try {
      setup({ isRecording: true });
      fireEvent.click(control());
      fireEvent.click(control());
      const card = screen.getByTestId("dock-recording-menu");
      expect(card.hasAttribute("data-leaving")).toBe(true);
      expect(card.textContent).toBe("EndPause");
      act(() => vi.advanceTimersByTime(300));
      expect(screen.queryByTestId("dock-recording-menu")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds only End recording where the phone app can't pause", () => {
    setup({ isRecording: true, onPause: undefined, onResume: undefined });
    fireEvent.click(control());
    expect(screen.getAllByRole("menuitem").map((row) => row.getAttribute("aria-label"))).toEqual(["End recording"]);
  });

  it("closes its menu on Escape and gives focus back to the pill", async () => {
    setup({ isRecording: true });
    fireEvent.click(control());
    const menu = screen.getByRole("menu", { name: "Recording" });
    fireEvent.keyDown(menu, { key: "Escape" });
    await act(async () => {});
    expect(control().getAttribute("aria-expanded")).toBe("false");
  });

  it("says a take runs on another screen, and offers End it where it may", () => {
    const onEndElsewhere = vi.fn();
    setup({ recordingElsewhere: true, onEndElsewhere });
    expect(control().textContent).toBe("Elsewhere");
    expect(control().getAttribute("aria-label")).toBe("Recording on another screen");
    fireEvent.click(control());
    fireEvent.click(screen.getByRole("menuitem", { name: "End it" }));
    expect(onEndElsewhere).toHaveBeenCalledTimes(1);
  });

  it("keeps its size with a spinner while a take saves", () => {
    setup({ isUploading: true });
    expect(control().getAttribute("aria-busy")).toBe("true");
    expect(control().getAttribute("aria-label")).toBe("Saving the recording");
    expect((control() as HTMLButtonElement).disabled).toBe(true);
    expect(control().querySelector(".phone-viewer-dock__record-spinner")).toBeTruthy();
  });

  it("names other devices recording this walk", () => {
    setup({ isRecording: true, otherDevices: [{ recordingId: "r2", label: "Chrome on Android", paused: false }] });
    expect(control().textContent).toBe("1:23+1");
    fireEvent.click(control());
    expect(screen.getByRole("menu").textContent).toContain("Also on Chrome on Android");
  });
});

describe("where RecordingToggle draws it", () => {
  const WALK = "11111111-1111-4111-8111-111111111111";
  function toggle() {
    return (
      <div data-testid="header-place">
        <RecordingToggle
          walkthroughId={WALK}
          activeRecordingId={null}
          activeRecordingPausedAt={null}
          onActiveRecordingChange={vi.fn()}
          onActiveRecordingPausedChange={vi.fn()}
        />
      </div>
    );
  }

  it("in this walk's dock while one shows, else in the top bar, without unmounting", async () => {
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    act(() => publishPhoneDockRecordPlace(WALK, slot));
    const { rerender } = render(toggle());
    await act(async () => {});
    expect(within(slot).getByRole("button", { name: "Start recording" })).toBeTruthy();
    expect(within(screen.getByTestId("header-place")).queryByRole("button")).toBeNull();
    // Another walk's dock is not this walk's.
    act(() => publishPhoneDockRecordPlace("other-walk", document.createElement("div")));
    expect(within(slot).getByRole("button", { name: "Start recording" })).toBeTruthy();
    // The dock goes (a desk, or no pages): back to the top bar.
    act(() => publishPhoneDockRecordPlace(WALK, null));
    rerender(toggle());
    expect(within(slot).queryByRole("button")).toBeNull();
    expect(within(screen.getByTestId("header-place")).getByRole("button", { name: "Start" })).toBeTruthy();
    slot.remove();
  });
});

describe("its look (phone-viewer-dock.css)", () => {
  const css = readFileSync(join(__dirname, "phone-viewer-dock.css"), "utf8");
  it("stacks its buttons at the pill's width, one unfolding after the other from behind the bar", () => {
    const stack = /\n\.phone-viewer-dock__record-stack \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(stack).toMatch(/flex-direction: column;/);
    expect(stack).toMatch(/\n {2}width: 100%;/);
    expect(stack).toMatch(/z-index: -1;/);
    expect(stack).toMatch(/animation: phone-dock-record-rise var\(--motion-state\) var\(--ease-out\);/);
    expect(css).toMatch(/\[data-action="end"\]:not\(:last-child\) \{\s*animation: phone-dock-record-unfold var\(--motion-state\) var\(--ease-out\) calc\(/);
    // On the narrowest phones the running pill is as wide as they need.
    const need = /min-width: (\d+)px;/.exec(stack)?.[1];
    expect(css.slice(css.indexOf("@media (max-width: 374px)"))).toContain(`min-width: ${need}px;`);
  });

  it("is the hub pill's size, red while a take runs, amber when paused, and drops its word on the narrowest phones", () => {
    const base = /\n\.phone-viewer-dock__record \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(base).toMatch(/height: 30px;/);
    expect(base).toMatch(/border-radius: 15px;/);
    expect(base).toMatch(/font-size: 12px;/);
    // One width from Record to a running clock: nothing in the dock shifts.
    expect(base).toMatch(/min-width: 84px;/);
    expect(css).toMatch(/__record\[data-state="recording"\] \{\s*border-color: var\(--destructive\);/);
    // Paused is amber: in red it looked as if it still recorded.
    expect(css).toMatch(/__record\[data-state="paused"\] \{\s*border-color: var\(--warn\);/);
    const narrow = css.slice(css.indexOf("@media (max-width: 374px)"));
    expect(narrow).toMatch(/\[data-state="idle"\] \.phone-viewer-dock__record-words/);
    // Its finger target is pinned to the bar, as the other dock buttons'.
    expect(css).toMatch(/\.phone-viewer-dock__record::after \{[^}]*calc\(-3px - var\(--phone-dock-drop, 0px\)\)/);
  });
});
