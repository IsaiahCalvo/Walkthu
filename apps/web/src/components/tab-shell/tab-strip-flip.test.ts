// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelTabFlip,
  playTabFlip,
  revealScrollLeft,
  snapshotTabs,
} from "./tab-strip-flip";

type Played = { node: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions };

let played: Played[] = [];
const boxes = new WeakMap<Element, { left: number; width: number }>();

function fakeAnimation(): Animation {
  return {
    id: "",
    cancel: vi.fn(),
    onfinish: null,
    oncancel: null,
  } as unknown as Animation;
}

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as unknown as typeof window.matchMedia;
}

beforeEach(() => {
  played = [];
  setReducedMotion(false);
  Element.prototype.animate = function animate(
    this: Element,
    keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: number | KeyframeAnimationOptions,
  ) {
    played.push({
      node: this,
      keyframes: keyframes as Keyframe[],
      options: options as KeyframeAnimationOptions,
    });
    return fakeAnimation();
  };
  Element.prototype.getAnimations = () => [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const box = boxes.get(this) ?? { left: 0, width: 0 };
    return { left: box.left, width: box.width, top: 0, height: 32, right: box.left + box.width, bottom: 32, x: box.left, y: 0, toJSON: () => ({}) } as DOMRect;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

function strip(tabs: Array<{ id: string; left: number; width: number }>) {
  const layer = document.createElement("div");
  const scroller = document.createElement("div");
  boxes.set(scroller, { left: 0, width: 800 });
  const home = document.createElement("button");
  home.dataset.testid = "tab-pill-home";
  boxes.set(home, { left: 0, width: 168 });
  scroller.appendChild(home);
  for (const tab of tabs) scroller.appendChild(drawingTab(tab));
  layer.appendChild(scroller);
  document.body.appendChild(layer);
  return { layer, scroller, home };
}

function drawingTab({ id, left, width }: { id: string; left: number; width: number }) {
  const node = document.createElement("div");
  node.dataset.walkthroughId = id;
  node.dataset.testid = "tab-pill-walkthrough";
  const name = document.createElement("button");
  name.textContent = id;
  const close = document.createElement("button");
  close.setAttribute("aria-label", `Close ${id}`);
  node.append(name, close);
  boxes.set(node, { left, width });
  return node;
}

const node = (scroller: HTMLElement, id: string) =>
  scroller.querySelector<HTMLElement>(`[data-walkthrough-id="${id}"]`)!;

describe("tab strip glide (KAL-865)", () => {
  it("slides a staying tab from where it was drawn, never animating its width", () => {
    const { scroller } = strip([
      { id: "a", left: 168, width: 220 },
      { id: "b", left: 388, width: 220 },
      { id: "c", left: 608, width: 220 },
    ]);
    const before = snapshotTabs(scroller);
    // Close "b": "c" moves left into its place.
    node(scroller, "b").remove();
    boxes.set(node(scroller, "c"), { left: 388, width: 220 });
    playTabFlip(scroller, before);

    const move = played.find((one) => one.node === node(scroller, "c"));
    expect(move?.keyframes).toEqual([{ translate: "220px 0" }, { translate: "0 0" }]);
    expect(move?.options).toMatchObject({ duration: 200, easing: "cubic-bezier(0.33, 1, 0.68, 1)" });
    for (const one of played) {
      for (const frame of one.keyframes) {
        expect(Object.keys(frame)).not.toContain("width");
        expect(Object.keys(frame)).not.toContain("left");
      }
    }
  });

  it("keeps a closed tab on screen as an inert copy that shrinks out", () => {
    const { scroller, layer } = strip([
      { id: "a", left: 168, width: 220 },
      { id: "b", left: 388, width: 220 },
    ]);
    const before = snapshotTabs(scroller);
    node(scroller, "b").remove();
    playTabFlip(scroller, before);

    const ghost = layer.querySelector<HTMLElement>("[data-tab-ghost]");
    expect(ghost).not.toBeNull();
    expect(ghost!.hasAttribute("inert")).toBe(true);
    expect(ghost!.dataset.walkthroughId).toBeUndefined();
    expect(ghost!.dataset.testid).toBeUndefined();
    expect(ghost!.style.left).toBe("388px");
    // The copy sits outside the scroller, so it never adds scroll width.
    expect(scroller.contains(ghost)).toBe(false);
    const exit = played.find((one) => one.node === ghost);
    expect(exit?.keyframes.at(-1)).toEqual({ clipPath: "inset(0 100% 0 0)", opacity: 0 });
  });

  it("grows a new tab in from its left edge", () => {
    const { scroller } = strip([{ id: "a", left: 168, width: 220 }]);
    const before = snapshotTabs(scroller);
    scroller.appendChild(drawingTab({ id: "b", left: 388, width: 220 }));
    playTabFlip(scroller, before);
    const entry = played.find((one) => one.node === node(scroller, "b"));
    expect(entry?.keyframes[0]).toEqual({ clipPath: "inset(0 100% 0 0)", opacity: 0 });
  });

  it("folds the room a narrowed tab lost instead of snapping its edge", () => {
    const { scroller, home } = strip([{ id: "a", left: 168, width: 220 }]);
    const before = snapshotTabs(scroller);
    // The Home tab goes compact: 168 to 40, and the drawing tab follows it.
    boxes.set(home, { left: 0, width: 40 });
    boxes.set(node(scroller, "a"), { left: 40, width: 220 });
    playTabFlip(scroller, before);
    expect(home.hasAttribute("data-tab-filling")).toBe(true);
    expect(home.style.getPropertyValue("--tab-flip-fill")).toBe("128px");
    const slide = played.find((one) => one.node === node(scroller, "a"));
    expect(slide?.keyframes[0]).toEqual({ translate: "128px 0" });
  });

  it("makes the scroll to the active tab part of the same glide", () => {
    const { scroller } = strip([
      { id: "a", left: 168, width: 220 },
      { id: "b", left: 900, width: 220 },
    ]);
    const before = snapshotTabs(scroller);
    // The strip scrolled 400px to show "b": every tab is drawn 400px left.
    boxes.set(node(scroller, "a"), { left: -232, width: 220 });
    boxes.set(node(scroller, "b"), { left: 500, width: 220 });
    playTabFlip(scroller, before);
    const b = played.find((one) => one.node === node(scroller, "b"));
    expect(b?.keyframes[0]).toEqual({ translate: "400px 0" });
  });

  it("changes at once under Reduce motion", () => {
    setReducedMotion(true);
    const { scroller, layer } = strip([
      { id: "a", left: 168, width: 220 },
      { id: "b", left: 388, width: 220 },
    ]);
    const before = snapshotTabs(scroller);
    node(scroller, "b").remove();
    playTabFlip(scroller, before);
    expect(played).toEqual([]);
    expect(layer.querySelector("[data-tab-ghost]")).toBeNull();
  });

  it("cancels its own glides and leaves other animations alone", () => {
    const { scroller } = strip([{ id: "a", left: 168, width: 220 }]);
    const mine = { id: "tab-flip-move", cancel: vi.fn() };
    const other = { id: "", cancel: vi.fn() };
    node(scroller, "a").getAnimations = () => [mine, other] as unknown as Animation[];
    node(scroller, "a").setAttribute("data-tab-filling", "");
    cancelTabFlip(scroller);
    expect(mine.cancel).toHaveBeenCalled();
    expect(other.cancel).not.toHaveBeenCalled();
    expect(node(scroller, "a").hasAttribute("data-tab-filling")).toBe(false);
  });
});

describe("revealScrollLeft", () => {
  it("scrolls only as far as needed to show the active tab whole", () => {
    expect(revealScrollLeft(0, 600, 100, 200)).toBeNull();
    expect(revealScrollLeft(0, 600, 500, 200)).toBe(100);
    expect(revealScrollLeft(300, 600, 100, 200)).toBe(100);
  });

  it("keeps the active tab clear of the pinned Home tab (#714)", () => {
    // Home is 44px wide and pinned at the left; the strip is 248px wide.
    // A tab scrolled under Home comes back out beside it, not behind it.
    expect(revealScrollLeft(120, 248, 140, 136, 44)).toBe(96);
    // A tab already clear of Home stays put.
    expect(revealScrollLeft(50, 248, 140, 136, 44)).toBeNull();
    // Past the right edge: scroll only as far as its end.
    expect(revealScrollLeft(0, 248, 140, 136, 44)).toBe(28);
    // The first tab after Home scrolls the strip all the way back.
    expect(revealScrollLeft(30, 248, 44, 136, 44)).toBe(0);
    // Wider than the lane beside Home: its start (the name) shows.
    expect(revealScrollLeft(0, 248, 300, 280, 44)).toBe(256);
  });
});
