// @vitest-environment jsdom

// Owner 2026-12-21: "we only have toggle options, but we should be able to use
// a slider" for the stroke width. The size card gets a slider between the
// typed number and the picks, and the phone sheet's Width slides to any size,
// on Survey's size scale (vendor/survey-viewer/src/utils/annotationSize.js).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WidthPill } from "./markup-style-controls";
import { SheetScaleSlider } from "./phone-tool-sheet-controls";
import { sizeSliderMarks, sizeSliderValueAt } from "@/vendor/survey-viewer/src/utils/annotationSize";

afterEach(cleanup);

function placeSlider(el: HTMLElement, width = 218) {
  el.getBoundingClientRect = () => ({ left: 0, top: 0, right: width, bottom: 28, width, height: 28, x: 0, y: 0, toJSON: () => ({}) });
  (el as unknown as { setPointerCapture: () => void }).setPointerCapture = () => {};
}

describe("stroke width slider", () => {
  it("uses Survey's size scale: half the track is about 7 pt of 1-50", () => {
    expect(sizeSliderValueAt(0, 1, 50, 1)).toBe(1);
    expect(sizeSliderValueAt(0.5, 1, 50, 1)).toBe(7.5);
    expect(sizeSliderValueAt(1, 1, 50, 1)).toBe(50);
  });

  it("puts a slider in the size card, and a drag sets the width once on release", () => {
    const onChange = vi.fn();
    render(<WidthPill value={2} raw onChange={onChange} />);
    fireEvent.click(screen.getByTestId("markup-width-pill"));
    const slider = screen.getByRole("slider", { name: "Width slider" });
    placeSlider(slider);
    // Halfway along the track (inset 9px each side).
    fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 109 });
    fireEvent.pointerMove(slider, { pointerId: 1, clientX: 140 });
    expect(onChange).not.toHaveBeenCalled();
    expect((screen.getByRole("spinbutton", { name: "Width" }) as HTMLInputElement).value).not.toBe("2");
    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(onChange).toHaveBeenCalledTimes(1);
    const set = onChange.mock.calls[0][0];
    expect(set).toBeGreaterThan(7);
    expect(set).toBeLessThan(20);
    expect([1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 32, 50]).not.toContain(set);
  });

  it("steps by half a point under 10 with the arrow keys", () => {
    const onChange = vi.fn();
    render(<WidthPill value={2} raw onChange={onChange} />);
    fireEvent.click(screen.getByTestId("markup-width-pill"));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Width slider" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith(2.5);
  });

  it("lets the phone sheet's Width reach a size between the presets", () => {
    const onRelease = vi.fn();
    render(<SheetScaleSlider ariaLabel="Line width" stops={[1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 32, 50]} value={2} unit="pt" continuous={{ decimals: 1 }} onRelease={onRelease} />);
    const slider = screen.getByRole("slider", { name: "Line width" });
    placeSlider(slider, 220);
    fireEvent.pointerDown(slider, { pointerId: 1, button: 0, clientX: 110 });
    fireEvent.pointerUp(slider, { pointerId: 1 });
    expect(onRelease).toHaveBeenCalledWith(7.5);
  });
});

describe("the phone Width slider's numbers (KAL-965, as Drawboard's)", () => {
  it("shows 1 2 5 10 20 50 under a continuous slider, and none on a stepped one", () => {
    const { container, rerender } = render(
      <SheetScaleSlider ariaLabel="Line width" stops={[1, 2, 4, 50]} value={3} unit="pt" continuous={{ decimals: 1 }} />,
    );
    const marks = Array.from(container.querySelectorAll(".phone-tool-sheet__marks > span"));
    expect(marks.map((mark) => mark.textContent)).toEqual(["1", "2", "5", "10", "20", "50"]);
    // Even gaps (owner 2026-12-30, KAL-1064): each number is a fifth of the track on.
    sizeSliderMarks(1, 50).forEach((mark, i) => expect(mark.fraction).toBeCloseTo(i / 5, 9));
    rerender(<SheetScaleSlider ariaLabel="Counter size" stops={[1, 2, 4, 50]} value={2} />);
    expect(container.querySelector(".phone-tool-sheet__marks")).toBeNull();
  });
});
