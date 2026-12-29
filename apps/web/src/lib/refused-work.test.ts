import { afterEach, beforeEach, expect, it, vi } from "vitest";
const { showToast } = vi.hoisted(() => ({ showToast: vi.fn() }));
vi.mock("@/vendor/survey-viewer/src/utils/toast", () => ({ showToast }));
import { tellWorkRefused } from "./refused-work";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  showToast.mockClear();
});

it("tells once how many changes were refused, and why", () => {
  tellWorkRefused("Walkthrough unavailable.");
  vi.advanceTimersByTime(300);
  tellWorkRefused("Walkthrough not found.");
  vi.advanceTimersByTime(800);
  expect(showToast.mock.calls).toEqual([["2 changes made with no connection weren’t saved, because you can’t edit this document any more."]]);
  tellWorkRefused("This walkthrough is locked.");
  vi.advanceTimersByTime(800);
  expect(showToast).toHaveBeenLastCalledWith("1 change made with no connection wasn’t saved, because this document is locked.");
  tellWorkRefused("Invalid mark");
  vi.advanceTimersByTime(800);
  expect(showToast).toHaveBeenLastCalledWith("1 change made with no connection wasn’t saved.");
});
