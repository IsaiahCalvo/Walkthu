// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ZoomControls } from "./zoom-controls";

function handlers() {
  return {
    onZoomIn: vi.fn(), onZoomOut: vi.fn(), onZoomPercentChange: vi.fn(), onPageNumberChange: vi.fn(),
    onFitPage: vi.fn(), onFitWidth: vi.fn(), onFitHeight: vi.fn(),
  };
}

function controls(props = handlers()) {
  return <ZoomControls {...props} scale={1} zoomMode="fit-page" activePageNumber={1} pageCount={3} placement="rail" railOpen={false} />;
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 0));
  vi.stubGlobal("cancelAnimationFrame", (frame: number) => window.clearTimeout(frame));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("Compact floor plan controls", () => {
  it("opens zoom percentage with one button activation and returns keyboard commit focus", async () => {
    const props = handlers();
    render(controls(props));
    fireEvent.click(screen.getByRole("button", { name: "Edit zoom percentage" }));
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });
    await waitFor(() => expect(document.activeElement).toBe(input));
    fireEvent.change(input, { target: { value: "160%" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(props.onZoomPercentChange).toHaveBeenCalledExactlyOnceWith(160);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit zoom percentage" })));
  });

  it("cancels percentage edits with Escape without changing zoom or bubbling to floor plan shortcuts", async () => {
    const props = handlers();
    render(controls(props));
    fireEvent.click(screen.getByRole("button", { name: "Edit zoom percentage" }));
    const input = screen.getByRole("textbox", { name: "Zoom percentage" });
    fireEvent.change(input, { target: { value: "160%" } });
    const escaped = vi.fn();
    window.addEventListener("keydown", escaped);
    try {
      fireEvent.keyDown(input, { key: "Escape" });
      expect(props.onZoomPercentChange).not.toHaveBeenCalled();
      expect(escaped).not.toHaveBeenCalled();
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Edit zoom percentage" })));
    } finally { window.removeEventListener("keydown", escaped); }
  });

  it("opens and navigates Fit by keyboard and restores its trigger after selecting or escaping", () => {
    const props = handlers();
    render(controls(props));
    const trigger = screen.getByRole("button", { name: "Fit options" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const page = screen.getByRole("menuitem", { name: "Fit Page" });
    expect(document.activeElement).toBe(page);
    fireEvent.keyDown(page, { key: "ArrowDown" });
    const width = screen.getByRole("menuitem", { name: "Fit Width" });
    expect(document.activeElement).toBe(width);
    fireEvent.click(width, { detail: 0 });
    expect(props.onFitWidth).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole("menu", { name: "Floor plan fit" })).toBeNull();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Fit Page" }), { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    expect(screen.queryByRole("menu", { name: "Floor plan fit" })).toBeNull();
  });

  it("positions the taller touch Fit menu using its measured height and follows strip scrolling", async () => {
    let bottom = 544;
    const rect = (left = 0, top = 0, width = 0, height = 0): DOMRect => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute("aria-label") === "Fit options") return rect(280, bottom - 44, 44, 44);
      if (this.getAttribute("data-testid") === "fit-menu") return rect(130, 0, 144, 138);
      return rect();
    });
    render(controls());
    fireEvent.click(screen.getByRole("button", { name: "Fit options" }));
    const menu = screen.getByTestId("fit-menu");
    await waitFor(() => expect(menu.style.top).toBe("406px"));
    bottom = 564;
    fireEvent.scroll(window);
    expect(menu.style.top).toBe("426px");
    expect(menu.style.position).toBe("fixed");
  });
});
