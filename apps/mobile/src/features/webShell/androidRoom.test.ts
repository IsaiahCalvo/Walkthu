import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEYBOARD_SETTLE_MS, createKeyboardHold, engineReportScript, engineVersionFrom, roomRoundPage, typingFrom, typingReportScript } from "./androidRoom";

const insets = { top: 24, right: 0, bottom: 16, left: 0 };

function reported(userAgent: string) {
  const postMessage = vi.fn();
  new Function("window", "navigator", engineReportScript)({ ReactNativeWebView: { postMessage } }, { userAgent });
  return postMessage.mock.calls[0][0] as string;
}

describe("room round the page on an Android phone", () => {
  it("reads the engine's version from what the page reports", () => {
    const data = reported("Mozilla/5.0 (Linux; Android 15; wv) AppleWebKit/537.36 Version/4.0 Chrome/124.0.6367.219 Mobile Safari/537.36");
    expect(engineVersionFrom(data)).toBe(124);
    expect(engineVersionFrom('{"v":1,"type":"ready"}')).toBeNull();
  });

  it("leaves the clock and the bottom bar free under an older engine", () => {
    expect(roomRoundPage(139, insets)).toEqual({ paddingTop: 24, paddingRight: 0, paddingBottom: 16, paddingLeft: 0 });
  });

  it("leaves the clock's room once, under a bar that has left it already", () => {
    expect(roomRoundPage(124, insets, true)).toEqual({ paddingTop: 0, paddingRight: 0, paddingBottom: 16, paddingLeft: 0 });
  });

  it("leaves it to the page where the page knows, and before the engine is known", () => {
    expect(roomRoundPage(140, insets)).toBeNull();
    expect(roomRoundPage(null, insets)).toBeNull();
  });
});

describe("the page tells of a field in use", () => {
  function page() {
    const heard: (boolean | null)[] = [];
    const on: Record<string, (event: unknown) => void> = {};
    const window = { ReactNativeWebView: { postMessage: (data: string) => heard.push(typingFrom(data)) } };
    const run = () => new Function("window", "document", typingReportScript)(window, { addEventListener: (name: string, fn: (event: unknown) => void) => { on[name] = fn; } });
    run();
    return { heard, on, run };
  }
  const input = { tagName: "INPUT", type: "text" };

  it("on focus and on blur, not between two fields and not for a tick box", () => {
    const { heard, on } = page();
    on.focusin({ target: { tagName: "INPUT", type: "checkbox" } });
    on.focusin({ target: input });
    on.focusout({ target: input, relatedTarget: { tagName: "TEXTAREA" } });
    on.focusin({ target: { tagName: "DIV", isContentEditable: true } });
    on.focusout({ target: { tagName: "DIV", isContentEditable: true }, relatedTarget: null });
    expect(heard).toEqual([true, true, false]);
  });

  it("is no other message", () => {
    expect(typingFrom('{"v":1,"type":"ready"}')).toBeNull();
    expect(engineVersionFrom("walkthru-typing:1")).toBeNull();
  });
});

describe("the web view's height under the keyboard", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  function phone() {
    const state = { up: false, height: null as number | null };
    const hold = createKeyboardHold({ keyboardUp: () => state.up, onChange: (height) => { state.height = height; } });
    hold.laidOut(411, 839);
    return { state, hold };
  }

  it("stays while the keyboard is up, and is let go once it is down", () => {
    const { state, hold } = phone();
    expect(state.height).toBeNull();
    hold.typing(true);
    expect(state.height).toBe(839);
    state.up = true;
    hold.typing(false);
    vi.advanceTimersByTime(KEYBOARD_SETTLE_MS);
    expect(state.height).toBe(839);
    state.up = false;
    hold.keyboardHidden();
    vi.advanceTimersByTime(KEYBOARD_SETTLE_MS);
    expect(state.height).toBeNull();
  });

  it("stays when the keyboard is put away with the field still in use, for the next tap on it", () => {
    const { state, hold } = phone();
    hold.typing(true);
    hold.keyboardHidden();
    vi.advanceTimersByTime(KEYBOARD_SETTLE_MS);
    expect(state.height).toBe(839);
  });

  it("goes when the phone turns, and takes the new height once the keyboard is down", () => {
    const { state, hold } = phone();
    hold.typing(true);
    state.up = true;
    hold.laidOut(839, 839);
    expect(state.height).toBeNull();
    hold.laidOut(839, 140);
    expect(state.height).toBeNull();
    state.up = false;
    hold.laidOut(839, 371);
    expect(state.height).toBe(371);
  });
});
