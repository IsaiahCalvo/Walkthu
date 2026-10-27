import { expect, it } from "vitest";
import { notesViewportBounds } from "./notes-viewport-bounds";

it("does not count Safari's keyboard scroll twice", () => {
  const view = { scrollX: 0, scrollY: 247, visualViewport: { pageLeft: 0, pageTop: 246.5, offsetLeft: 0, offsetTop: 246.5, width: 1180, height: 266 } } as Window;
  expect(notesViewportBounds(view)).toEqual({ left: 0, top: -.5, right: 1180, bottom: 265.5 });
});

it("retains a viewport pan relative to document scrolling", () => {
  const view = { scrollX: 10, scrollY: 100, visualViewport: { pageLeft: 22, pageTop: 180, offsetLeft: 12, offsetTop: 80, width: 820, height: 711 } } as Window;
  expect(notesViewportBounds(view)).toEqual({ left: 12, top: 80, right: 832, bottom: 791 });
});
