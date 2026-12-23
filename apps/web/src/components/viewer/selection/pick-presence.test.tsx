// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { hasAnyPageSelection } from "@/vendor/survey-viewer/src/utils/pageSelectionPresence.js";
import { usePickPresence } from "./pick-presence";

afterEach(cleanup);

it("tells the page engine of a pick in the viewer in front, so arrows nudge and turn no page", () => {
  const marks = renderHook(({ ids, front }) => usePickPresence(ids, front), {
    initialProps: { ids: new Set(["mark"]), front: true },
  });
  const nodes = renderHook(({ ids }) => usePickPresence(ids, true), { initialProps: { ids: new Set(["node"]) } });
  expect(hasAnyPageSelection()).toBe(true);
  nodes.rerender({ ids: new Set<string>() });
  expect(hasAnyPageSelection()).toBe(true);
  marks.rerender({ ids: new Set(["mark"]), front: false });
  expect(hasAnyPageSelection()).toBe(false);
  marks.rerender({ ids: new Set(["mark"]), front: true });
  marks.unmount();
  expect(hasAnyPageSelection()).toBe(false);
});
