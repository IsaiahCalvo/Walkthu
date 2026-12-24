// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { retry, toggle } = vi.hoisted(() => ({ retry: vi.fn(), toggle: vi.fn() }));
vi.mock("./use-sync-status", () => ({ retryWaitingChanges: retry }));
vi.mock("./full-screen", () => ({ canFullScreen: () => true, toggleFullScreen: toggle }));

import { OPEN_SEARCH_TEXT_EVENT, useViewerShortcutKeys } from "./viewer-shortcut-keys";

const keepZoom = vi.fn();
const search = vi.fn();
const onSearch = (event: Event) => search((event as CustomEvent).detail.walkthroughId);

function Harness({ enabled = true }: { enabled?: boolean }) {
  useViewerShortcutKeys({ enabled, walkthroughId: "w1", onKeepZoom: keepZoom });
  return <input aria-label="note" />;
}

/** True when the app took the key from the browser. */
function press(target: Element, key: string, more: KeyboardEventInit = {}) {
  return !fireEvent.keyDown(target, { key, code: `Key${key.toUpperCase()}`, ctrlKey: true, ...more });
}

beforeEach(() => {
  vi.clearAllMocks();
  window.addEventListener(OPEN_SEARCH_TEXT_EVENT, onSearch);
});
afterEach(() => {
  cleanup();
  window.removeEventListener(OPEN_SEARCH_TEXT_EVENT, onSearch);
});

describe("the open file's keys", () => {
  it("Ctrl+F opens Search text, from a field too", () => {
    render(<Harness />);
    expect(press(document.body, "f")).toBe(true);
    expect(press(screen.getByLabelText("note"), "f")).toBe(true);
    expect(search.mock.calls).toEqual([["w1"], ["w1"]]);
  });

  it("Ctrl+S sends what waits and never opens the browser's save window", () => {
    render(<Harness />);
    expect(press(document.body, "s")).toBe(true);
    expect(press(screen.getByLabelText("note"), "s")).toBe(true);
    expect(retry).toHaveBeenCalledTimes(2);
    expect(press(document.body, "s", { repeat: true })).toBe(true);
    expect(retry).toHaveBeenCalledTimes(2);
  });

  it("Ctrl+M keeps this zoom and Ctrl+Shift+F goes full screen, but not while typing", () => {
    render(<Harness />);
    press(document.body, "m");
    press(document.body, "F", { shiftKey: true });
    expect(keepZoom).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledTimes(1);
    press(screen.getByLabelText("note"), "m");
    press(screen.getByLabelText("note"), "F", { shiftKey: true });
    expect(keepZoom).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a viewer kept behind another tab", () => {
    render(<Harness enabled={false} />);
    expect(press(document.body, "s")).toBe(false);
    expect(press(document.body, "f")).toBe(false);
    expect(search).not.toHaveBeenCalled();
  });
});
