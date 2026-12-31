// @vitest-environment jsdom

// Owner 2026-12-21: "we only have toggle options, but we should be able to use
// a slider" for the stroke width. The size card gets a slider between the
// typed number and the picks, on Survey's size scale; the phone drawer's slider
// is Survey's own, tested there (vendor/survey-viewer/src/utils/annotationSize.js).
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WidthPill } from "./markup-style-controls";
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

  // Even gaps (owner 2026-12-30, KAL-1064): each number is a fifth of the track on.
  it("marks 1 2 5 10 20 50 at even gaps", () => {
    const marks = sizeSliderMarks(1, 50);
    expect(marks).toHaveLength(6);
    marks.forEach((mark, i) => expect(mark.fraction).toBeCloseTo(i / 5, 9));
  });
});
