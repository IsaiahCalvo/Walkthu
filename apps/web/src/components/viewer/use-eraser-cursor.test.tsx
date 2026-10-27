// @vitest-environment jsdom
import { useRef } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useEraserCursor } from "./use-eraser-cursor";

afterEach(cleanup);

function Surface() {
  const ref = useRef<SVGSVGElement>(null);
  useEraserCursor(ref, true, 20);
  return <svg ref={ref} />;
}

it("shows a circle at the touch point with the painted eraser size, then clears it", () => {
  const view = render(<Surface />), svg = view.container.querySelector("svg")!;
  Object.defineProperties(svg, {
    clientWidth: { value: 1000 }, clientHeight: { value: 800 },
    getScreenCTM: { value: () => ({ a: 1, b: 0, c: 0, d: 1, e: 10, f: 20 }) },
    getBoundingClientRect: { value: () => ({ left: 10, top: 20, width: 750, height: 600 }) },
  });
  const pointer = (type: string) => {
    const event = new Event(type);
    Object.defineProperties(event, { pointerType: { value: "touch" }, clientX: { value: 200 }, clientY: { value: 300 } });
    svg.dispatchEvent(event);
  };
  pointer("pointerdown");
  const ring = document.querySelector<HTMLElement>("[data-eraser-cursor]")!;
  expect(ring.style.display).toBe("block");
  expect(ring.style.width).toBe("30px");
  expect(ring.style.transform).toBe("translate(185px,285px)");
  pointer("pointerup");
  expect(ring.style.display).toBe("none");
  view.unmount();
  expect(document.querySelector("[data-eraser-cursor]")).toBeNull();
});
