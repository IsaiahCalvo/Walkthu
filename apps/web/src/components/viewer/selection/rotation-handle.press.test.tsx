// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RotationHandle } from "./rotation-handle";

// The drawing captures the pointer when a turn starts, so in a browser the
// button itself never gets the moves, the lift or the click: they land on
// `document.body` here.
describe("the turn handle's degree box", () => {
  const onAngle = vi.fn();
  const box = () => document.querySelector("[data-rotation-input-field]");
  const field = () => screen.getByLabelText<HTMLInputElement>("Rotation angle in degrees");
  const finger = { pointerId: 3, pointerType: "mouse", button: 0 };
  beforeEach(() => {
    vi.useFakeTimers();
    onAngle.mockReset();
    render(<RotationHandle angle={20} onAngle={onAngle} aria-label="Rotate" placeKey="a"
      frame={{ top: { x: 50, y: 0 }, bottom: { x: 50, y: 100 }, offset: 36, scale: 1, handleScale: 1, phone: false, hidden: false }}
      styleAt={() => ({})} />);
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const press = () => {
    const button = screen.getByLabelText("Rotate");
    fireEvent.pointerEnter(button, finger);
    act(() => void vi.advanceTimersByTime(200));
    fireEvent.pointerDown(button, { ...finger, clientX: 100, clientY: 100 });
    fireEvent.pointerLeave(button, finger);
  };

  it("stays up for the whole turn, however long, and goes at the lift", () => {
    press();
    fireEvent.pointerMove(document.body, { ...finger, clientX: 60, clientY: 90 });
    act(() => void vi.advanceTimersByTime(2_000));
    expect(field().value).toBe("20");
    fireEvent.pointerUp(document.body, { ...finger, clientX: 60, clientY: 90 });
    expect(box()).toBeNull();
    expect(onAngle).not.toHaveBeenCalled();
  });

  it("takes a typed angle after a click", () => {
    press();
    fireEvent.pointerUp(document.body, { ...finger, clientX: 100, clientY: 100 });
    expect(document.activeElement).toBe(field());
    fireEvent.change(field(), { target: { value: "30" } });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onAngle).toHaveBeenCalledWith(30);
    expect(box()).toBeNull();
  });

  it("a press on another mark ends the typing before that mark is picked", () => {
    press();
    fireEvent.pointerUp(document.body, { ...finger, clientX: 100, clientY: 100 });
    fireEvent.change(field(), { target: { value: "30" } });
    const picks = vi.fn(() => expect(onAngle).toHaveBeenCalledWith(30));
    fireEvent.pointerDown(field(), finger);
    expect(box()).not.toBeNull();
    document.body.addEventListener("pointerdown", picks, { once: true });
    fireEvent.pointerDown(document.body, finger);
    expect(picks).toHaveBeenCalled();
    expect(onAngle).toHaveBeenCalledTimes(1);
    expect(box()).toBeNull();
  });
});
