import { expect, it, vi } from "vitest";

vi.mock("react", () => ({ useSyncExternalStore: () => null }));
import { getToastChrome, setToastChrome, TOAST_GUTTER, toastPlace } from "./toastChrome";

it("holds the screen's chrome for the toast stack until the screen clears it", () => {
  expect(getToastChrome()).toBeNull();
  setToastChrome({ top: 80, left: 44 });
  const first = getToastChrome();
  expect(first).toEqual({ top: 80, left: 44 });
  // The same place again is no change (no re-render for the hosts).
  setToastChrome({ top: 80, left: 44 });
  expect(getToastChrome()).toBe(first);
  setToastChrome(null);
  expect(getToastChrome()).toBeNull();
});

// Review: the viewer's placement reached every host while it was mounted,
// a Modal's on top included.
it("places only the screen's own host by the screen's chrome; a Modal's host keeps its own", () => {
  const chrome = { top: 80, left: 44 };
  const kept = { top: 12, left: 30 };
  expect(toastPlace(44, chrome, true, kept)).toEqual({ top: 80, left: 44 });
  expect(toastPlace(52, chrome, false, kept)).toEqual({ top: 52, left: TOAST_GUTTER });
  expect(toastPlace(44, null, true, kept)).toEqual({ top: 44, left: TOAST_GUTTER });
  // A sheet or a popover keeps where the stack was, rail and all.
  expect(toastPlace("keep", chrome, false, kept)).toBe(kept);
});
