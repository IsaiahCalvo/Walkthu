// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { wheelThrough } from "./wheel-through";

afterEach(() => { document.body.innerHTML = ""; });

function setUp() {
  document.body.innerHTML = `
    <div data-mobile-pdf-surface="" id="hidden"><div data-mobile-pdf-surface="false" id="hidden-page"></div></div>
    <div data-mobile-pdf-surface="" id="area"><div data-mobile-pdf-surface="false" id="page"></div></div>
    <div id="bar"><button>Colour</button></div>`;
  for (const id of ["area", "page"]) Object.defineProperty(document.getElementById(id)!, "clientWidth", { value: 900 });
  const page = document.getElementById("page")!;
  page.scrollBy = vi.fn() as never;
  return { page, bar: document.getElementById("bar")! };
}
const wheel = (init: WheelEventInit) => new WheelEvent("wheel", { bubbles: true, cancelable: true, ...init });

it("scrolls the page in view from a wheel over the bar", () => {
  const { page, bar } = setUp();
  wheelThrough(bar);
  const event = wheel({ deltaY: 120 });
  bar.querySelector("button")!.dispatchEvent(event);
  expect(page.scrollBy).toHaveBeenCalledWith({ left: 0, top: 120 });
  expect(event.defaultPrevented).toBe(true);
});

it("hands a zoom to the page at the same point", () => {
  const { page, bar } = setUp();
  wheelThrough(bar);
  const heard: WheelEvent[] = [];
  page.addEventListener("wheel", (event) => heard.push(event));
  bar.dispatchEvent(wheel({ deltaY: -100, ctrlKey: true, clientX: 300, clientY: 200 }));
  expect(heard).toHaveLength(1);
  expect(heard[0]).toMatchObject({ deltaY: -100, ctrlKey: true, clientX: 300, clientY: 200 });
  expect(page.scrollBy).not.toHaveBeenCalled();
});

it("stops when the bar goes", () => {
  const { page, bar } = setUp();
  wheelThrough(bar)();
  bar.dispatchEvent(wheel({ deltaY: 120 }));
  expect(page.scrollBy).not.toHaveBeenCalled();
});
