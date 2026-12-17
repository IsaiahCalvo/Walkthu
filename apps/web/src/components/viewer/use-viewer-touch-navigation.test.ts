// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest";
import { startsMarkDrag } from "./use-viewer-touch-navigation";

afterEach(() => document.body.replaceChildren());

// Review: with Select on a phone, a flick could follow a mark's drag.
it("knows a touch on a handle, a vertex or the picked mark's body starts the mark's drag", () => {
  document.body.innerHTML = `
    <div id="host">
      <svg>
        <g data-stroke-selection="mark:1"></g>
        <circle id="handle" data-selection-handle="se"></circle>
        <circle id="vertex" data-poly-vertex="2"></circle>
        <path id="ink" data-picked-ink=""></path>
        <g><path id="picked" data-stroke-hit-segment="mark:1:0"></path></g>
        <path id="other" data-stroke-hit-segment="mark:2:0"></path>
        <rect id="blank"></rect>
      </svg>
    </div>`;
  const host = document.getElementById("host")!;
  const on = (id: string) => startsMarkDrag(document.getElementById(id), host);
  expect(["handle", "vertex", "ink", "picked"].map(on)).toEqual([true, true, true, true]);
  expect(["other", "blank"].map(on)).toEqual([false, false]);
  expect(startsMarkDrag(null, host)).toBe(false);
});
