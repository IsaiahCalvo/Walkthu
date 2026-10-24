// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerViewOptions } from "./viewer-view-options";
import { loadPageGrid } from "./survey/view-options/utils/pageGrid";
import { readAnnotationSnapping } from "./survey/view-options/utils/annotationPreferences";

describe("Survey viewer view options", () => {
  beforeEach(() => { localStorage.clear(); document.documentElement.removeAttribute("data-page-grid"); });
  afterEach(cleanup);
  it("turns the real page-grid CSS selector on and off and remembers it", () => {
    const view = render(<ViewerViewOptions />);
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(document.documentElement.getAttribute("data-page-grid")).toBe("on");
    expect(loadPageGrid()).toBe(true);
    view.unmount();
    render(<ViewerViewOptions />);
    expect(screen.getByRole("button", { name: "Page grid" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Page grid" }));
    expect(document.documentElement.hasAttribute("data-page-grid")).toBe(false);
    expect(loadPageGrid()).toBe(false);
  });
  it("shares the snap switch with geometry and Shift+S while ignoring typing", () => {
    localStorage.setItem("walkthru:annotation-snapping", "on");
    render(<ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "test" }}><ViewerViewOptions /></ViewerActiveStateProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Snapping" }));
    expect(readAnnotationSnapping()).toBe(false);
    fireEvent.keyDown(window, { key: "S", code: "KeyS", shiftKey: true });
    expect(readAnnotationSnapping()).toBe(true);
    const input = document.createElement("input"); document.body.appendChild(input); input.focus();
    fireEvent.keyDown(input, { key: "S", code: "KeyS", shiftKey: true });
    expect(readAnnotationSnapping()).toBe(true);
    input.remove();
  });
  it("handles Shift+S once when a cached inactive viewer is mounted", () => {
    localStorage.setItem("walkthru:annotation-snapping", "on");
    render(<>
      <ViewerActiveStateProvider value={{ isActive: false, walkthroughId: "hidden" }}><ViewerViewOptions /></ViewerActiveStateProvider>
      <ViewerActiveStateProvider value={{ isActive: true, walkthroughId: "active" }}><ViewerViewOptions /></ViewerActiveStateProvider>
    </>);
    fireEvent.keyDown(window, { key: "S", code: "KeyS", shiftKey: true });
    expect(readAnnotationSnapping()).toBe(false);
    expect(screen.getAllByRole("button", { name: "Snapping" }).every(button => button.getAttribute("aria-pressed") === "false")).toBe(true);
  });

});
