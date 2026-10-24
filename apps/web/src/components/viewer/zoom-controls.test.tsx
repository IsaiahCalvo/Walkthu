// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZoomControls } from "./zoom-controls";

describe("slim rail zoom controls", () => {
  afterEach(cleanup);
  it("orders the zoom and page controls like Survey and calls real actions", () => {
    const onZoomIn = vi.fn(), onPageNumberChange = vi.fn(), onFitWidth = vi.fn();
    render(<ZoomControls scale={1} zoomMode="fit-page" activePageNumber={2} pageCount={4} onZoomIn={onZoomIn} onZoomOut={vi.fn()} onZoomPercentChange={vi.fn()} onPageNumberChange={onPageNumberChange} onFitPage={vi.fn()} onFitWidth={onFitWidth} onFitHeight={vi.fn()} placement="rail" railOpen={false} />);
    const buttons = within(screen.getByTestId("zoom-controls")).getAllByRole("button");
    expect(buttons.slice(0, 3).map(button => button.getAttribute("aria-label"))).toEqual(["Zoom in", "Edit zoom percentage", "Zoom out"]);
    expect(screen.getByRole("button", { name: "Zoom out" }).querySelector("svg")).toBeTruthy();
    expect(screen.getByTestId("rail-page-dot")).toBeTruthy();
    fireEvent.click(buttons[0]);
    expect(onZoomIn).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageNumberChange).toHaveBeenCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Fit options" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Fit Width" }));
    expect(onFitWidth).toHaveBeenCalledOnce();
  });
});
