// @vitest-environment jsdom
// Walkthru #691 (Grok; tester on master ca13b87): on a phone with the mic
// blocked, "Microphone access blocked…" sat under the page bar over the tool
// row (Redo, Pan, Select, Node), took their taps, had no Close and never
// left. #692: on a phone held sideways the Node card's notes editor was cut
// off below the capped card and could not be reached.
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import { RecordingToggleView } from "./recording-toggle-view";
import { POPUP_BODY_CLASS, POPUP_CARD_STAGE_CLASS } from "./pin-layer/popup-styles";

// The note low on the screen is the phone's; a computer uses the toast stack.
beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query === PHONE_LAYOUT_MEDIA,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderNote(onDismissError: (() => void) | undefined = vi.fn()) {
  render(
    <RecordingToggleView
      isRecording={false}
      isPaused={false}
      displayedLevel={0}
      elapsedMs={0}
      isPending={false}
      isUploading={false}
      error="Microphone access blocked. Allow it in your browser settings to record."
      errorTone="danger"
      onStart={vi.fn()}
      onPause={vi.fn()}
      onResume={vi.fn()}
      onStop={vi.fn()}
      onDismissError={onDismissError}
    />,
  );
  return document.body.querySelector<HTMLElement>("[data-recording-phone-note]")!;
}

it("sits low on the screen with the toasts, not over the tool row under the page bar", () => {
  const note = renderNote();
  expect(note.className).toContain("bottom-[calc(env(safe-area-inset-bottom,0px)+76px)]");
  expect(note.className).not.toMatch(/(^|\s)top-/);
  // Still clear of the 44px toggles in the plan's corners (#614).
  expect(note.className).toContain("inset-x-[60px]");
});

it("lets taps on its words through and has a Close button that puts it away", () => {
  const dismiss = vi.fn();
  const note = renderNote(dismiss);
  expect(note.className).toContain("pointer-events-none");
  const close = within(note).getByRole("button", { name: "Close notice" });
  expect(close.closest(".pointer-events-auto")).not.toBeNull();
  // A 44px touch target on a phone: 24px with a 10px pad on every side.
  expect(close.className).toContain("phone:after:-inset-2.5");
  fireEvent.click(note.querySelector("span")!);
  expect(dismiss).not.toHaveBeenCalled();
  fireEvent.click(close);
  expect(dismiss).toHaveBeenCalledOnce();
});

it("is still read out as an alert", () => {
  const note = renderNote();
  expect(note.getAttribute("role")).toBe("alert");
});

it("on a short screen the capped Node card scrolls, and its body keeps its height (#692)", () => {
  expect(POPUP_CARD_STAGE_CLASS.full).toContain("[@media(max-height:500px)]:overflow-y-auto");
  expect(POPUP_CARD_STAGE_CLASS.full).toContain("[@media(max-height:500px)]:overscroll-contain");
  expect(POPUP_BODY_CLASS).toContain("[@media(max-height:500px)]:shrink-0");
  // A tall screen keeps the body giving up height inside the cap.
  expect(POPUP_BODY_CLASS).toContain("min-h-0");
});

it("is a row of the one toast stack on a computer, so no toast covers it", () => {
  vi.unstubAllGlobals();
  const dismiss = vi.fn();
  render(
    <RecordingToggleView
      isRecording={false}
      isPaused={false}
      displayedLevel={0}
      elapsedMs={0}
      isPending={false}
      isUploading={false}
      error="The recording is saved on this device."
      errorTone="info"
      onStart={vi.fn()}
      onPause={vi.fn()}
      onResume={vi.fn()}
      onStop={vi.fn()}
      onDismissError={dismiss}
    />,
  );
  expect(document.body.querySelector("[data-recording-phone-note]")).toBeNull();
  const stack = document.body.querySelector<HTMLElement>("[data-toast-stack]")!;
  const note = within(stack).getByRole("status");
  expect(note.textContent).toContain("saved on this device");
  fireEvent.click(within(note).getByRole("button", { name: "Close notice" }));
  expect(dismiss).toHaveBeenCalledOnce();
});
