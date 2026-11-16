// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { useEraserRing } from "./use-eraser-ring";

function Probe({ enabled, radius }: { enabled: boolean; radius: number }) {
  const ref = useRef<SVGSVGElement | null>(null);
  useEraserRing(ref, enabled, radius);
  return <svg ref={ref} data-testid="surface" />;
}

function ring() {
  return document.querySelector<HTMLElement>("[data-eraser-ring]");
}

describe("useEraserRing", () => {
  afterEach(cleanup);
  it("shows a ring the eraser's size under a finger and hides it on lift", () => {
    const { getByTestId, unmount } = render(<Probe enabled radius={12} />);
    const surface = getByTestId("surface");
    expect(ring()?.style.display).toBe("none");
    surface.dispatchEvent(new PointerEvent("pointerdown", { clientX: 100, clientY: 50, pointerType: "touch" }));
    expect(ring()?.style.display).toBe("block");
    expect(ring()?.style.width).toBe("24px");
    expect(ring()?.style.transform).toBe("translate(88px,38px)");
    surface.dispatchEvent(new PointerEvent("pointerup", { pointerType: "touch" }));
    expect(ring()?.style.display).toBe("none");
    unmount();
    expect(ring()).toBeNull();
  });

  it("keeps the ring under a hovering mouse after a click", () => {
    const { getByTestId } = render(<Probe enabled radius={8} />);
    const surface = getByTestId("surface");
    surface.dispatchEvent(new PointerEvent("pointermove", { clientX: 10, clientY: 10, pointerType: "mouse" }));
    surface.dispatchEvent(new PointerEvent("pointerup", { pointerType: "mouse" }));
    expect(ring()?.style.display).toBe("block");
  });

  it("adds nothing when the eraser is off", () => {
    render(<Probe enabled={false} radius={8} />);
    expect(ring()).toBeNull();
  });
});
