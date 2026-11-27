// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { publishMarkups, resetMarkupsStore, setMarkupPageSize } from "../markups/markups-store";
import { PropertiesPanel } from "./properties-panel";
import {
  PROPERTIES_APPLY_EVENT,
  setPropertiesPanelOpen,
  type PropertiesApplyDetail,
} from "./properties-panel-store";

const ring = [
  { xPct: 0.1, yPct: 0.25 },
  { xPct: 0.2, yPct: 0.25 },
  { xPct: 0.2, yPct: 0.5 },
  { xPct: 0.1, yPct: 0.5 },
  { xPct: 0.1, yPct: 0.25 },
];
const mark = {
  id: "a",
  walkthrough_id: "w",
  floor_id: "f",
  pageIndex: 0,
  kind: "pen",
  updated_at: "2026-11-16T00:00:00Z",
  stroke: {
    points: ring,
    geometry: { type: "centerline", segments: [ring] },
    color: "#000000",
    opacity: 1,
    widthPx: 2,
    shape: { kind: "rect" },
  },
} as unknown as AnnotationRecord;

afterEach(() => {
  cleanup();
  resetMarkupsStore();
  setPropertiesPanelOpen(false);
});

describe("PropertiesPanel", () => {
  it("shows the picked mark's box and sends a typed X", () => {
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect(screen.getByText("1 annotation selected")).toBeTruthy();
    expect(screen.getByText("Rectangle")).toBeTruthy();
    const x = screen.getByLabelText("X") as HTMLInputElement;
    expect(x.value).toBe("60");
    expect((screen.getByLabelText("W") as HTMLInputElement).value).toBe("60");

    const seen: PropertiesApplyDetail[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(PROPERTIES_APPLY_EVENT, listener);
    fireEvent.change(x, { target: { value: "120" } });
    fireEvent.keyDown(x, { key: "Enter" });
    fireEvent.blur(x);
    window.removeEventListener(PROPERTIES_APPLY_EVENT, listener);
    expect(seen).toHaveLength(1);
    expect(seen[0]!.changes[0]!.annotationId).toBe("a");

    fireEvent.click(screen.getByRole("button", { name: "Close properties" }));
    expect(screen.queryByTestId("properties-panel")).toBeNull();
  });

  it("docks a 260px panel on the document, not inside the page zoom", () => {
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
    });
    render(<PropertiesPanel walkthroughId="w" />);
    const panel = screen.getByTestId("properties-panel");
    expect(panel.parentElement).toBe(document.body);
    expect(panel.style.width).toBe("260px");
  });

  it("stays closed after dismiss until the pick changes", () => {
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
    });
    render(<PropertiesPanel walkthroughId="w" />);
    fireEvent.click(screen.getByRole("button", { name: "Close properties" }));
    expect(screen.queryByTestId("properties-panel")).toBeNull();
    act(() => publishMarkups("w", { "f:0": [mark] }, new Set(["a"])));
    expect(screen.queryByTestId("properties-panel")).toBeNull();
  });

  it("hides with nothing picked", () => {
    act(() => {
      publishMarkups("w", { "f:0": [mark] }, new Set());
      setPropertiesPanelOpen(true);
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect(screen.queryByTestId("properties-panel")).toBeNull();
  });
});
