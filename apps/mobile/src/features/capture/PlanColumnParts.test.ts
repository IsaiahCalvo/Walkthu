// @vitest-environment jsdom
import { createElement } from "react";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ColumnWatch } from "./PlanColumnParts";
import { columnLayout } from "./pageColumn";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(import.meta.url);
  return createRequire(require.resolve("react-dom/package.json"))("react");
});
vi.mock("react-native-reanimated", () => ({
  defineAnimation: vi.fn(),
  useDerivedValue: vi.fn(),
  // Run the reaction once, as the UI thread would on the first frame.
  useAnimatedReaction: <T,>(prepare: () => T, react: (next: T, previous: T | null) => void) => react(prepare(), null),
}));
vi.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));
vi.mock("./PlanRaster", () => ({ PlanRaster: () => null }));
vi.mock("./MarkAdjustment", () => ({ MarkAdjustment: () => null }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Review (KAL-950): on a far jump the pages near the view and the landing
// page were joined into one run, mounting dozens of pages for a frame.
it("mounts at most 8 pages round the landing page on the first frame of a far jump", () => {
  const layout = columnLayout(375, Array.from({ length: 40 }, () => 1));
  const onRange = vi.fn(), onCurrent = vi.fn();
  const shared = <T,>(value: T) => ({ value, get: () => value, set: vi.fn() });
  const root = createRoot(document.createElement("div"));
  act(() => root.render(createElement(ColumnWatch, {
    // The view still at the top; the move to page 30 has just begun.
    transform: shared({ scale: 1, x: 0, y: 0 }) as never, layout, boxHeight: 600,
    current: shared(0) as never, hold: shared({ index: 30, y: -10000 }) as never, onCurrent, onRange,
  })));
  expect(onCurrent).toHaveBeenCalledWith(30);
  const [first, last] = onRange.mock.calls[0]!;
  expect(last - first + 1).toBeLessThanOrEqual(8);
  expect(first).toBeLessThanOrEqual(30);
  expect(last).toBeGreaterThanOrEqual(30);
  act(() => root.unmount());
});
