// @vitest-environment jsdom
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetBackLayersForTests } from "@/lib/back-layer";
import { PhoneSheet } from "./phone-sheet";
import { SHEET_CLOSE_MS, SHEET_EASE, SHEET_OPEN_MS, chooseRelease, commitTypingIn, springKeyframes } from "./sheet-motion";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  resetBackLayersForTests();
});

describe("Survey's sheet numbers (M2)", () => {
  it("rises in 450ms and leaves in 220ms on the iOS sheet curve", () => {
    expect(SHEET_OPEN_MS).toBe(450);
    expect(SHEET_CLOSE_MS).toBe(220);
    expect(SHEET_EASE).toBe("cubic-bezier(0.32, 0.72, 0, 1)");
  });

  it("settles on a critically damped spring from the finger's speed, with no bounce", () => {
    const { points, ms } = springKeyframes(120, 0, 0.5);
    expect(points[0]!.y).toBe(120);
    expect(points.at(-1)!.y).toBe(0);
    expect(ms).toBeGreaterThanOrEqual(140);
    expect(ms).toBeLessThanOrEqual(420);
    // Critically damped from rest or a downward speed: it never crosses below its rest.
    expect(points.every((p) => p.y >= -0.5)).toBe(true);
  });

  it("from Full, a pull down only steps to Standard; from Standard it closes", () => {
    const base = { expandable: true, topStandard: 270, topFull: 0 };
    expect(chooseRelease({ ...base, start: "full", top: 200, vy: 2 })).toBe("standard");
    expect(chooseRelease({ ...base, start: "standard", top: 370, vy: 0 })).toBe("close");
    expect(chooseRelease({ ...base, start: "standard", top: 120, vy: 0 })).toBe("full");
    expect(chooseRelease({ ...base, start: "standard", top: 250, vy: -1 })).toBe("full");
    expect(chooseRelease({ ...base, start: "standard", top: 260, vy: 0 })).toBe("standard");
  });

  it("ends the typing in a sheet before it goes (KAL-461)", () => {
    const box = document.createElement("div");
    const field = document.createElement("input");
    box.appendChild(field);
    document.body.appendChild(box);
    field.focus();
    const blurred = vi.fn();
    field.addEventListener("blur", blurred);
    expect(commitTypingIn(box)).toBe(true);
    expect(blurred).toHaveBeenCalled();
    box.remove();
  });
});

function Harness({ onClose, onBlur }: { onClose: () => void; onBlur: () => void }) {
  const [open, setOpen] = useState(true);
  return (
    <PhoneSheet
      open={open}
      onClose={() => {
        onClose();
        setOpen(false);
      }}
      label="Properties"
      title="1 mark"
      testId="sheet"
      expandable
    >
      <input aria-label="X" onBlur={onBlur} />
      <div data-testid="row">Row</div>
    </PhoneSheet>
  );
}

describe("PhoneSheet (M2)", () => {
  it("saves what was typed before a tap on the dim closes it", async () => {
    const order: string[] = [];
    render(<Harness onClose={() => order.push("close")} onBlur={() => order.push("blur")} />);
    await waitFor(() => expect(screen.getByRole("dialog").dataset.phase).toBe("open"));
    act(() => (screen.getByLabelText("X") as HTMLInputElement).focus());
    fireEvent.click(screen.getByTestId("sheet-backdrop"));
    expect(order).toEqual(["blur", "close"]);
  });

  it("opens a browse sheet at Standard, and typing takes it to Full", async () => {
    render(<Harness onClose={() => {}} onBlur={() => {}} />);
    const sheet = screen.getByRole("dialog");
    expect(sheet.dataset.detent).toBe("standard");
    await waitFor(() => expect(sheet.dataset.phase).toBe("open"));
    act(() => (screen.getByLabelText("X") as HTMLInputElement).focus());
    expect(sheet.dataset.detent).toBe("full");
  });

  it("follows a finger that pulls down anywhere on it, and closes past the line", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} onBlur={() => {}} />);
    await waitFor(() => expect(screen.getByRole("dialog").dataset.phase).toBe("open"));
    // The touch listeners attach in an effect just after "open" shows.
    await act(async () => {});
    const row = screen.getByTestId("row");
    let clock = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    fireEvent.touchStart(row, { touches: [{ clientX: 100, clientY: 300 }] });
    clock = 100;
    // The sheet takes the finger once it has moved past the slop...
    fireEvent.touchMove(row, { touches: [{ clientX: 100, clientY: 310 }] });
    clock = 300;
    fireEvent.touchMove(row, { touches: [{ clientX: 100, clientY: 450 }] });
    expect(screen.getByRole("dialog").style.transform).toBe("translateY(140px)");
    clock = 600;
    fireEvent.touchMove(row, { touches: [{ clientX: 100, clientY: 450 }] });
    clock = 900;
    fireEvent.touchEnd(row, { changedTouches: [{ clientX: 100, clientY: 450 }] });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves a sideways move alone", async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} onBlur={() => {}} />);
    await waitFor(() => expect(screen.getByRole("dialog").dataset.phase).toBe("open"));
    // The touch listeners attach in an effect just after "open" shows.
    await act(async () => {});
    const row = screen.getByTestId("row");
    fireEvent.touchStart(row, { touches: [{ clientX: 100, clientY: 300 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 300, clientY: 320 }] });
    fireEvent.touchMove(row, { touches: [{ clientX: 300, clientY: 500 }] });
    fireEvent.touchEnd(row, { changedTouches: [{ clientX: 300, clientY: 500 }] });
    expect(onClose).not.toHaveBeenCalled();
  });
});
