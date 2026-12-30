// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DRAG_GLIDE, DRAG_GLIDE_MS, dragGlide, glideFrom, useDragCursor } from "./drag-motion";

const box = (left: number, top: number) =>
  ({ left, top, right: left + 40, bottom: top + 20, width: 40, height: 20, x: left, y: top }) as DOMRect;

function setReducedMotion(on: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: on && query.includes("reduce"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

describe("drag motion", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("uses the suite's one glide: 200ms ease out", () => {
    setReducedMotion(false);
    expect(DRAG_GLIDE_MS).toBe(200);
    expect(dragGlide()).toEqual({ duration: 200, easing: "cubic-bezier(0.33, 1, 0.68, 1)" });
    expect(dragGlide()).toBe(DRAG_GLIDE);
  });

  it("has no glide with Reduce motion", () => {
    setReducedMotion(true);
    expect(dragGlide()).toBeNull();
    const node = document.createElement("div");
    node.animate = vi.fn();
    node.getBoundingClientRect = () => box(100, 0);
    expect(glideFrom(node, { left: 0, top: 0 })).toBeNull();
    expect(node.animate).not.toHaveBeenCalled();
  });

  it("glides an item from where it was drawn into its gap", () => {
    setReducedMotion(false);
    const node = document.createElement("div");
    const animation = { cancel: vi.fn() } as unknown as Animation;
    node.animate = vi.fn().mockReturnValue(animation);
    node.getBoundingClientRect = () => box(100, 50);

    expect(glideFrom(node, { left: 80, top: 62 })).toBe(animation);
    expect(node.animate).toHaveBeenCalledWith(
      [{ translate: "-20px 12px" }, { translate: "0px 0px" }],
      { duration: 200, easing: "cubic-bezier(0.33, 1, 0.68, 1)" },
    );
  });

  it("does nothing when the item is already in its gap", () => {
    setReducedMotion(false);
    const node = document.createElement("div");
    node.animate = vi.fn();
    node.getBoundingClientRect = () => box(100, 50);
    expect(glideFrom(node, { left: 100.2, top: 50 })).toBeNull();
    expect(node.animate).not.toHaveBeenCalled();
  });

  it("ends a glide still running before it measures the next one", () => {
    setReducedMotion(false);
    const node = document.createElement("div");
    const first = { cancel: vi.fn() } as unknown as Animation;
    node.animate = vi.fn().mockReturnValueOnce(first).mockReturnValue({ cancel: vi.fn() });
    node.getBoundingClientRect = () => box(100, 50);
    glideFrom(node, { left: 0, top: 50 });
    glideFrom(node, { left: 200, top: 50 });
    expect(first.cancel).toHaveBeenCalledTimes(1);
  });
});

describe("useDragCursor", () => {
  it("marks only what is under the pointer while any drag is lifted, and nothing after the last", () => {
    const marked = () => document.querySelectorAll('[data-drag-cursor="grabbing"]');
    const [one, two] = [document.createElement("p"), document.createElement("p")];
    document.body.append(one, two);
    const over = (node: Element) => node.dispatchEvent(new Event("pointerover", { bubbles: true }));
    const a = renderHook(({ on }) => useDragCursor(on), { initialProps: { on: false } });
    over(one);
    expect(marked()).toHaveLength(0);
    a.rerender({ on: true });
    const b = renderHook(() => useDragCursor(true));
    over(one);
    over(two);
    expect([...marked()]).toEqual([two]);
    a.rerender({ on: false });
    expect([...marked()]).toEqual([two]);
    b.unmount();
    expect(marked()).toHaveLength(0);
    a.unmount();
    one.remove();
    two.remove();
  });
});
