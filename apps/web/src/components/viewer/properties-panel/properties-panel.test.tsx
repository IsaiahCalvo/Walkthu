// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import { publishMarkups, resetMarkupsStore, setMarkupPageSize } from "../markups/markups-store";
import { publishPick, registerPickMover, type PickedMarkFacts } from "../selection/pick-move";
import { PropertiesPanel } from "./properties-panel";
import {
  isPropertiesPanelOpen,
  PROPERTIES_APPLY_EVENT,
  resetPropertiesPanelForTests,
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

const pdfPolygon: PickedMarkFacts = {
  id: "12R", kind: "Polygon", locked: false, movable: true,
  box: { left: 0.5, top: 0.5, right: 0.6, bottom: 0.75 }, width: 0.1, height: 0.25, turn: 0,
  sizable: false, turnable: true, colours: ["#ff0000"], takesWords: true, author: "Dana", created: null,
};

afterEach(() => {
  cleanup();
  resetMarkupsStore();
  setPropertiesPanelOpen(true);
});

describe("PropertiesPanel", () => {
  it("a pick alone never opens it; Expand menu does, and the next visit keeps the choice, as in Survey", () => {
    window.localStorage.clear();
    resetPropertiesPanelForTests();
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect(screen.queryByText("1 annotation selected")).toBeNull();
    act(() => setPropertiesPanelOpen(true));
    expect(screen.getByText("1 annotation selected")).toBeTruthy();
    resetPropertiesPanelForTests();
    expect(isPropertiesPanelOpen()).toBe(true);
  });

  it("shows the picked mark and sends a typed X (#441)", async () => {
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

    // The shared tooltip, never a native title; no selected grey on hover.
    // Survey's header: Collapse menu (panelRight glyph), then the pin.
    const pin = screen.getByRole("button", { name: "Pin to side panel" });
    expect(pin.getAttribute("data-tip")).toBe("Pin to side panel");
    const close = screen.getByRole("button", { name: "Collapse menu" });
    expect(close.compareDocumentPosition(pin) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(close.querySelector("rect")).not.toBeNull();
    expect(close.getAttribute("data-tip")).toBe("Collapse menu");
    expect(close.hasAttribute("title")).toBe(false);
    expect(close.className).not.toContain("bg-elev-3");
    expect(document.querySelector("[data-testid='properties-panel'] [title]")).toBeNull();
    fireEvent.click(close);
    // It leaves on the panel exit time, then it is gone.
    await waitFor(() => expect(screen.queryByTestId("properties-panel")).toBeNull());
  });

  it("counts and moves the PDF's own marks with yours, in one Undo step", () => {
    const mover = {
      begin: () => ({ left: 0.5, top: 0.5, right: 0.6, bottom: 0.75 }),
      preview: vi.fn(), drop: vi.fn(), cancel: vi.fn(), dropFrame: vi.fn(),
    };
    const forget = registerPickMover("w", "imported", "f:0", mover);
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
      publishPick("w", "imported", "f:0", {
        count: 1, ids: ["12R"], box: mover.begin(), locked: false, transformable: true, slanted: false,
        dragging: false, paint: [], copyable: true, panel: { pageKey: "f:0", marks: [pdfPolygon] },
      });
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect(screen.getByText("2 annotations selected")).toBeTruthy();
    expect(screen.getByText("Mixed subjects")).toBeTruthy();
    const type = (label: string, value: string) => {
      const seen: PropertiesApplyDetail[] = [];
      const listener = (event: Event) => seen.push((event as CustomEvent).detail);
      window.addEventListener(PROPERTIES_APPLY_EVENT, listener);
      const input = screen.getByLabelText(label) as HTMLInputElement;
      const before = input.value;
      fireEvent.change(input, { target: { value } });
      fireEvent.keyDown(input, { key: "Enter" });
      fireEvent.blur(input);
      window.removeEventListener(PROPERTIES_APPLY_EVENT, listener);
      return { before, seen };
    };
    // One box round both: 60 to 360 across, 100 to 300 down.
    const moved = type("X", "120");
    expect(moved.before).toBe("60");
    expect(mover.drop).toHaveBeenCalledWith(0.1, 0, moved.seen[0]!.groupId);
    expect(moved.seen[0]!.groupId).toBeTruthy();
    // Survey sizes and turns one mark at a time.
    for (const label of ["W", "H", "R"]) expect((screen.getByLabelText(label) as HTMLInputElement).disabled).toBe(true);
    act(() => publishPick("w", "imported", "f:0", null));
    forget();
  });

  it("has Survey's sections for the picked mark", () => {
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect([...document.querySelectorAll("[data-props-section]")].map((node) => node.getAttribute("data-props-section")))
      .toEqual(["subject", "note", "transform", "colours", "stroke", "border", "fill"]);
    expect(screen.getByRole("textbox", { name: "Subject" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Note" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Grid" })).toBeTruthy();
  });

  it("gives a Counter a pin and a number, each with its own colour (KAL-1065)", () => {
    const counter = {
      ...mark,
      stroke: {
        ...mark.stroke, color: "#ffffff", shape: { kind: "ellipse", fillColor: "#ef4444" },
        counter: { seriesId: "s", seriesName: "Count 1", seriesStart: 1, displayNumber: 1, numberColor: "#ffffff" },
      },
    } as unknown as AnnotationRecord;
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [counter] }, new Set(["a"]));
    });
    const sent: unknown[] = [];
    const listen = (event: Event) => sent.push((event as CustomEvent).detail.patch);
    window.addEventListener("walkthrough.stroke.style.requested", listen);
    render(<PropertiesPanel walkthroughId="w" />);
    const section = (id: string) => document.querySelector<HTMLElement>(`[data-props-section="${id}"]`)!;
    expect(section("stroke")).toBeNull();
    fireEvent.click(within(section("pin")).getByRole("button", { name: /Blue/ }));
    fireEvent.click(within(section("number")).getByRole("button", { name: /Black/ }));
    window.removeEventListener("walkthrough.stroke.style.requested", listen);
    expect(sent).toEqual([{ fillColor: "#0000ff", fillOpacity: 1 }, { color: "#000000" }]);
  });

  it("keeps the fill a drag raises from no fill, though its own previews already show one (KAL-1065)", () => {
    const withFill = (shape: object) => ({ ...mark, stroke: { ...mark.stroke, shape: { kind: "rect", ...shape } } }) as unknown as AnnotationRecord;
    const show = (record: AnnotationRecord) => act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [record] }, new Set(["a"]));
    });
    show(withFill({ fillColor: "none" }));
    const sent: { phase?: string; patch: object }[] = [];
    const listen = (event: Event) => sent.push((event as CustomEvent).detail);
    window.addEventListener("walkthrough.stroke.style.requested", listen);
    render(<PropertiesPanel walkthroughId="w" />);
    const slider = screen.getByRole("slider", { name: "Fill opacity" });
    fireEvent.input(slider, { target: { value: "20" } });
    show(withFill({ fillColor: "#ffffff", fillOpacity: 0.2 }));
    fireEvent.input(slider, { target: { value: "40" } });
    fireEvent.pointerUp(slider);
    window.removeEventListener("walkthrough.stroke.style.requested", listen);
    expect(sent.at(-1)?.phase).not.toBe("preview");
    expect(sent.at(-1)?.patch).toEqual({ fillColor: "#ffffff", fillOpacity: 0.4 });
  });

  it("keeps typed words with the mark they were typed for when the next press picks another", () => {
    const other = { ...mark, id: "b" };
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark, other] }, new Set(["a"]));
    });
    render(<><PropertiesPanel walkthroughId="w" /><div data-testid="page" /></>);
    const seen: PropertiesApplyDetail[] = [];
    const listener = (event: Event) => seen.push((event as CustomEvent).detail);
    window.addEventListener(PROPERTIES_APPLY_EVENT, listener);
    const page = screen.getByTestId("page");
    // The page picks on the press, before the focus moves.
    page.addEventListener("pointerdown", () => act(() => publishMarkups("w", { "f:0": [mark, other] }, new Set(["b"]))));
    const subject = screen.getByRole<HTMLInputElement>("textbox", { name: "Subject" });
    act(() => subject.focus());
    fireEvent.change(subject, { target: { value: "  Fire   door " } });
    fireEvent.pointerDown(page);
    window.removeEventListener(PROPERTIES_APPLY_EVENT, listener);
    expect(seen.flatMap(({ changes }) => changes.map(({ annotationId, stroke }) => [annotationId, (stroke as { subject?: string }).subject])))
      .toEqual([["a", "Fire door"]]);
    expect(subject.value).toBe("");
  });

  it("keeps phone Properties open when Escape cancels a field, then closes the sheet", async () => {
    const matchMedia = vi.fn((media: string) => ({
      matches: media.includes("max-device-width: 599px"),
      media,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal("matchMedia", matchMedia);
    try {
      act(() => {
        setMarkupPageSize("f:0", { width: 600, height: 400 });
        publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
        setPropertiesPanelOpen(true);
      });
      render(<PropertiesPanel walkthroughId="w" />);

      // The phone sheet (../phone-sheet.tsx): its close button is 44px in its
      // stylesheet, and every box is 44px tall with 16px words.
      const sheet = screen.getByRole("dialog", { name: "Properties" });
      expect(sheet.getAttribute("aria-modal")).toBe("true");
      const close = screen.getByRole("button", { name: "Close properties" });
      expect(close.classList).toContain("phone-sheet__close");
      for (const name of ["X", "Y", "W", "H", "Turn"]) {
        const input = screen.getByRole("textbox", { name });
        const box = input.closest("label");
        expect(box?.classList).toContain("phone:h-11");
        expect(box?.classList).toContain("focus-within:ring-2");
        expect(input.classList).toContain("phone:text-base");
      }

      const x = screen.getByRole<HTMLInputElement>("textbox", { name: "X" });
      const onApply = vi.fn();
      window.addEventListener(PROPERTIES_APPLY_EVENT, onApply);
      try {
        act(() => x.focus());
        fireEvent.change(x, { target: { value: "120" } });
        expect(fireEvent.keyDown(x, { key: "Escape" })).toBe(false);
        expect(x.value).toBe("60");
        expect(onApply).not.toHaveBeenCalled();
        expect(screen.getByTestId("properties-panel")).toBeTruthy();

        // Escape anywhere in the sheet closes it; it slides out, then goes.
        expect(fireEvent.keyDown(sheet, { key: "Escape" })).toBe(false);
        expect(isPropertiesPanelOpen()).toBe(false);
        await waitFor(() => expect(screen.queryByTestId("properties-panel")).toBeNull());
      } finally {
        window.removeEventListener(PROPERTIES_APPLY_EVENT, onApply);
      }
    } finally {
      setPropertiesPanelOpen(false);
      vi.unstubAllGlobals();
    }
  });

  it("hides with nothing picked", () => {
    act(() => {
      publishMarkups("w", { "f:0": [mark] }, new Set());
      setPropertiesPanelOpen(true);
    });
    render(<PropertiesPanel walkthroughId="w" />);
    expect(screen.queryByTestId("properties-panel")).toBeNull();
  });

  it("portals into [data-popup-portal] so canvas zoom transform never shrinks it (#439)", () => {
    const portalHost = document.createElement("div");
    portalHost.setAttribute("data-popup-portal", "");
    document.body.appendChild(portalHost);
    try {
      act(() => {
        setMarkupPageSize("f:0", { width: 600, height: 400 });
        publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
        setPropertiesPanelOpen(true);
      });
      const { container } = render(
        <div style={{ transform: "scale(0.27)" }}>
          <PropertiesPanel walkthroughId="w" />
        </div>,
      );
      const panel = screen.getByTestId("properties-panel");
      expect(portalHost.contains(panel)).toBe(true);
      expect(container.contains(panel)).toBe(false);
    } finally {
      portalHost.remove();
    }
  });

  it("portals into its own ancestor [data-popup-portal] rather than another hidden tab's portal (#439)", () => {
    act(() => {
      setMarkupPageSize("f:0", { width: 600, height: 400 });
      publishMarkups("w", { "f:0": [mark] }, new Set(["a"]));
      setPropertiesPanelOpen(true);
    });
    render(
      <>
        <div style={{ visibility: "hidden", pointerEvents: "none" }}>
          <div data-popup-portal="" data-testid="tab-1-portal" />
        </div>
        <div style={{ visibility: "visible" }}>
          <div data-popup-portal="" data-testid="tab-2-portal">
            <div style={{ transform: "scale(0.27)" }} data-testid="tab-2-zoom">
              <PropertiesPanel walkthroughId="w" />
            </div>
          </div>
        </div>
      </>,
    );
    const panel = screen.getByTestId("properties-panel");
    expect(screen.getByTestId("tab-1-portal").contains(panel)).toBe(false);
    expect(screen.getByTestId("tab-2-portal").contains(panel)).toBe(true);
    expect(screen.getByTestId("tab-2-zoom").contains(panel)).toBe(false);
  });
});

describe("PropertiesPanel pinned to the side panel (M6)", () => {
  it("docks beside the right rail, makes room for itself, and stays with nothing picked", async () => {
    const { setPropertiesPanelPinned, resetPropertiesPanelForTests } = await import("./properties-panel-store");
    resetPropertiesPanelForTests();
    const scope = document.createElement("div");
    scope.setAttribute("data-viewer-scope", "");
    const portal = document.createElement("div");
    portal.setAttribute("data-popup-portal", "");
    scope.appendChild(portal);
    document.body.appendChild(scope);
    render(<PropertiesPanel walkthroughId="w-pin" />, { container: portal });
    act(() => setPropertiesPanelPinned(true));
    const dock = await screen.findByTestId("properties-panel");
    expect(dock.hasAttribute("data-docked")).toBe(true);
    expect(dock.className).toContain("w-[260px]");
    expect(scope.style.getPropertyValue("--properties-dock-width")).toBe("260px");
    expect(screen.getByText("Pick a mark to see its settings here.")).toBeTruthy();
    // Survey's: pinned with nothing picked it reads "Select", and has no
    // Collapse menu.
    expect(screen.getByText("Select")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Collapse menu" })).toBeNull();
    expect(screen.getByRole("button", { name: "Unpin side panel" })).toBeTruthy();
    act(() => setPropertiesPanelPinned(false));
    expect(scope.style.getPropertyValue("--properties-dock-width")).toBe("");
    resetPropertiesPanelForTests();
    scope.remove();
  });
});
