import { expect, it, vi } from "vitest";

vi.mock("react", () => ({ useSyncExternalStore: () => null }));
import { getToastChrome, setToastChrome } from "./toastChrome";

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
