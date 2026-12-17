// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { installEditCancelOnPinch } from "./edit-cancel-on-pinch";

class FakePointer extends MouseEvent {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? "mouse";
    this.isPrimary = init.isPrimary ?? false;
  }
}

function down(target: Element, pointerId: number) {
  const event = new FakePointer("pointerdown", { pointerId, pointerType: "touch", bubbles: true });
  target.dispatchEvent(event);
}

describe("a second finger ends the first finger's edit", () => {
  it("sends the first finger's target a pointercancel, once", () => {
    (window as unknown as { PointerEvent: typeof FakePointer }).PointerEvent = FakePointer;
    const host = document.createElement("div");
    const stroke = document.createElement("div");
    host.appendChild(stroke);
    document.body.appendChild(host);
    const cancelled = vi.fn();
    stroke.addEventListener("pointercancel", (event) => cancelled((event as unknown as FakePointer).pointerId));
    const install = installEditCancelOnPinch(host);
    down(stroke, 1);
    expect(cancelled).not.toHaveBeenCalled();
    down(host, 2);
    expect(cancelled).toHaveBeenCalledWith(1);
    install.cancelAll();
    expect(cancelled).toHaveBeenCalledTimes(1);
    install.uninstall();
    host.remove();
  });
});
