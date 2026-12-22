// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  followViewportResize,
  POPUP_MAX_HEIGHT_VAR,
  POPUP_MAX_WIDTH_VAR,
  getPopupScaleFactors,
  getPopupTransformOrigin,
  MIN_POPUP_SCALE,
  usePopupFloatingPosition,
} from "./use-popup-floating-position";

describe("popup floating position helpers", () => {
  it("shrinks the popup with the drawing, but never below a readable size, and never past full", () => {
    expect(getPopupScaleFactors(0)).toEqual({
      pinVisualScale: 0.01,
      popupScale: MIN_POPUP_SCALE,
    });
    expect(getPopupScaleFactors(0.5)).toEqual({
      pinVisualScale: 0.5,
      popupScale: MIN_POPUP_SCALE,
    });
    expect(getPopupScaleFactors(0.9).popupScale).toBe(0.9);
    expect(getPopupScaleFactors(4)).toEqual({
      pinVisualScale: 4,
      popupScale: 1,
    });
  });

  it("keeps the popup full size on a phone, whatever the zoom", () => {
    expect(getPopupScaleFactors(0.25, true)).toEqual({
      pinVisualScale: 0.25,
      popupScale: 1,
    });
    expect(getPopupScaleFactors(4, true).popupScale).toBe(1);
  });

  it("anchors scale from the side nearest the pin", () => {
    expect(getPopupTransformOrigin("top")).toBe("50% 100%");
    expect(getPopupTransformOrigin("top-start")).toBe("50% 100%");
    expect(getPopupTransformOrigin("bottom")).toBe("50% 0%");
    expect(getPopupTransformOrigin("left-end")).toBe("100% 50%");
    expect(getPopupTransformOrigin("right")).toBe("0% 50%");
  });
});

describe("followViewportResize", () => {
  it("clears the card's caps and places it again when the keyboard goes down", () => {
    const listeners: Array<() => void> = [];
    const viewport = {
      height: 471,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal("visualViewport", viewport);
    const card = document.createElement("div");
    card.style.setProperty(POPUP_MAX_HEIGHT_VAR, "262px");
    card.style.setProperty(POPUP_MAX_WIDTH_VAR, "220px");
    const update = vi.fn();
    const stop = followViewportResize(card, update);

    listeners.forEach((fn) => fn());
    expect(update).not.toHaveBeenCalled();

    viewport.height = 874;
    listeners.forEach((fn) => fn());
    expect(update).toHaveBeenCalledTimes(1);
    expect(card.style.getPropertyValue(POPUP_MAX_HEIGHT_VAR)).toBe("");
    expect(card.style.getPropertyValue(POPUP_MAX_WIDTH_VAR)).toBe("");

    stop();
    expect(viewport.removeEventListener).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("a card that grows", () => {
  it("drops the small card's caps, so the side is judged by its whole height", () => {
    const pin = document.body.appendChild(document.createElement("div"));
    const card = document.body.appendChild(document.createElement("div"));
    const { result, rerender } = renderHook(
      ({ stage, zoom }) => usePopupFloatingPosition({ pinElement: pin, zoom, stage }),
      { initialProps: { stage: "compact-mid", zoom: 1 } },
    );
    result.current.setFloatingRef(card as HTMLDivElement);
    card.style.setProperty(POPUP_MAX_HEIGHT_VAR, "200px");
    card.style.setProperty(POPUP_MAX_WIDTH_VAR, "180px");

    rerender({ stage: "compact-mid", zoom: 1.5 });
    expect(card.style.getPropertyValue(POPUP_MAX_HEIGHT_VAR)).toBe("200px");

    rerender({ stage: "full", zoom: 1.5 });
    expect(card.style.getPropertyValue(POPUP_MAX_HEIGHT_VAR)).toBe("");
    expect(card.style.getPropertyValue(POPUP_MAX_WIDTH_VAR)).toBe("");
    pin.remove();
    card.remove();
  });
});
