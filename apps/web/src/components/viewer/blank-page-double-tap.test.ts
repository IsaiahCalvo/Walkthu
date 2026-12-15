// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { installBlankPageDoubleTap, registerPageMarkHits } from "./blank-page-double-tap";

function fixture() {
  const host = document.createElement("div");
  host.innerHTML = '<div><div data-page-key="sheet"><button>Menu</button><span data-annotation-id="a">Note</span></div></div>';
  const layer = host.firstElementChild as HTMLElement;
  const page = layer.firstElementChild as HTMLElement;
  Object.defineProperties(host, { clientWidth: { value: 432 }, clientHeight: { value: 492 } });
  let transform = { tx: 16, ty: 76, scale: 1 };
  const box = () => new DOMRect(transform.tx, transform.ty, transform.scale * 400, transform.scale * 400);
  page.getBoundingClientRect = layer.getBoundingClientRect = box;
  const apply = vi.fn((next: typeof transform) => { transform = next; });
  const remove = installBlankPageDoubleTap(host, {
    layer: () => layer, size: () => ({ w: 400, h: 400 }), transform: () => transform,
    reject: ({ width }) => width > 30, apply,
  });
  let time = 0;
  const send = (type: string, x = 120, target: Element = page, radius = 4) => {
    const event = new Event(type, { bubbles: true });
    const touch = { clientX: x, clientY: 180, radiusX: radius, radiusY: radius };
    Object.defineProperty(event, "timeStamp", { value: time += 48 });
    Object.assign(event, { touches: type === "touchend" ? [] : [touch], changedTouches: [touch] });
    target.dispatchEvent(event);
  };
  const tap = (x = 120, target?: Element, radius?: number) => {
    send("touchstart", x, target, radius);
    send("touchend", x, target, radius);
  };
  return { apply, tap, send, page, remove, wait: () => { time += 400; } };
}

it("zooms around the tapped point and fits the page on the next pair", () => {
  const f = fixture();
  f.tap(); f.tap();
  expect(f.apply).toHaveBeenCalledWith({ tx: -88, ty: -28, scale: 2 }, "custom");
  f.tap(); f.tap();
  expect(f.apply).toHaveBeenLastCalledWith({ tx: 16, ty: 76, scale: 1 }, "fit-page");
  f.remove();
  f.tap(); f.tap();
  expect(f.apply).toHaveBeenCalledTimes(2);
});

it("ignores controls, annotations, palms, drags, cancellation, distant and slow taps", () => {
  const f = fixture();
  for (const target of f.page.children) { f.tap(120, target); f.tap(120, target); }
  f.tap(120, f.page, 30); f.tap(120, f.page, 30);
  f.send("touchstart"); f.send("touchmove", 190); f.send("touchend");
  f.tap(); f.send("touchstart"); f.send("touchcancel"); f.tap();
  f.tap(250); f.wait(); f.tap(250);
  expect(f.apply).not.toHaveBeenCalled();
  f.remove();
});

it("does not zoom on a painted mark that passes touches through to the page", () => {
  const f = fixture();
  const hit = vi.fn((x: number) => x === 120 ? "note" : null);
  const unregister = registerPageMarkHits(f.page, hit);
  f.tap(); f.tap();
  expect(hit).toHaveBeenCalledWith(120, 180, "touch");
  expect(f.apply).not.toHaveBeenCalled();
  f.tap(128); f.tap(); f.tap(128);
  expect(f.apply).not.toHaveBeenCalled();
  unregister();
  f.tap(128);
  expect(f.apply).toHaveBeenCalledTimes(1);
  f.remove();
});
