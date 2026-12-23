// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
import { MarkupsPanel } from "./floor-rail-markups-panel";
import {
  publishMarkups,
  registerMarkupsLoader,
  resetMarkupsStore,
  setMarkupPageSize,
} from "./markups/markups-store";

function sheet(key: string, sheetNumber: number): SheetEntry {
  const [floorId, pageIndex] = key.split(":");
  return {
    key,
    floorId: floorId!,
    pageIndex: Number(pageIndex),
    sheetNumber,
    title: `Sheet ${sheetNumber}`,
    nodeCount: 0,
    thumbnailHint: "PDF",
    assetFormat: "pdf",
    signedUrl: null,
  };
}

function mark(id: string, stroke: Partial<AnnotationRecord["stroke"]>, pageIndex = 0): AnnotationRecord {
  return {
    id,
    walkthrough_id: "w",
    floor_id: "floor-1",
    pageIndex,
    kind: "pen",
    stroke: {
      points: [
        { xPct: 0.1, yPct: 0.1 },
        { xPct: 0.5, yPct: 0.1 },
      ],
      color: "#00aa00",
      opacity: 1,
      widthPx: 2,
      ...stroke,
    },
    updated_at: "2026-11-13T00:00:00.000Z",
  };
}

describe("MarkupsPanel", () => {
  afterEach(() => {
    cleanup();
    resetMarkupsStore();
  });

  it("asks for every sheet, lists marks live, totals readings and opens a picked row", async () => {
    const loader = vi.fn(async () => {});
    registerMarkupsLoader("w", loader);
    const onOpenMarkup = vi.fn();
    render(
      <MarkupsPanel
        walkthroughId="w"
        entries={[sheet("floor-1:0", 1), sheet("floor-1:1", 2)]}
        isActive
        onOpenMarkup={onOpenMarkup}
      />,
    );
    await act(async () => {});
    expect(loader).toHaveBeenCalledOnce();
    expect(screen.getByTestId("markups-summary").textContent).toBe(
      "No annotations yet. Marks you draw show up here.",
    );
    // Only the centred line over an empty list, as Survey: no search field.
    expect(screen.getByTestId("markups-summary").parentElement!.className).toContain("is-empty");
    expect(screen.queryByLabelText("Search annotations")).toBeNull();

    act(() => {
      setMarkupPageSize("floor-1:0", { width: 720, height: 720 });
      publishMarkups(
        "w",
        {
          "floor-1:0": [
            mark("len-1", { shape: { kind: "line" }, measure: { kind: "length", scale: scaleFromPreset("1/4")! } }),
            mark("note-1", { text: { kind: "callout", value: "Check panel", fontSizePx: 14 } }),
          ],
          "floor-1:1": [mark("pen-1", {}, 1)],
        },
        new Set(["note-1"]),
      );
    });

    expect(screen.getByTestId("markups-summary").textContent).toBe("3 annotations");
    expect(screen.getByTestId("markups-totals").textContent).toContain("16 ft");
    const lengthRow = document.querySelector('[data-markup-row="len-1"]') as HTMLElement;
    expect(lengthRow.textContent).toContain(`16' 0"`);
    expect(lengthRow.textContent).toContain("p. 1");

    fireEvent.click(lengthRow);
    expect(onOpenMarkup).toHaveBeenCalledWith(
      expect.objectContaining({ id: "len-1", floorId: "floor-1", pageIndex: 0, box: { xPct: 0.1, yPct: 0.1, wPct: 0.4, hPct: 0 } }),
      ["len-1"],
    );
    // Shift adds to the pick on the same page; Ctrl takes a picked mark out.
    fireEvent.click(lengthRow, { shiftKey: true });
    expect(onOpenMarkup.mock.lastCall![1].sort()).toEqual(["len-1", "note-1"]);
    fireEvent.click(document.querySelector('[data-markup-row="note-1"]')!, { ctrlKey: true });
    expect(onOpenMarkup.mock.lastCall![1]).toEqual([]);

    fireEvent.click(screen.getByText("Measurements only"));
    expect(screen.getByTestId("markups-summary").textContent).toBe("1 of 3 annotations");
    fireEvent.click(screen.getByText("Clear"));

    fireEvent.click(within(screen.getByRole("group", { name: "Show kinds" })).getByText("Pen strokes"));
    expect(screen.getByTestId("markups-summary").textContent).toBe("1 of 3 annotations");
    expect(document.querySelector('[data-markup-row="pen-1"]')).not.toBeNull();
    expect(document.querySelector('[data-markup-row="len-1"]')).toBeNull();

    fireEvent.click(screen.getByText("Clear"));
    fireEvent.change(screen.getByLabelText("Search annotations"), { target: { value: "panel" } });
    expect(screen.getByTestId("markups-summary").textContent).toBe("1 of 3 annotations");
    expect(document.querySelector('[data-markup-row="note-1"]')).not.toBeNull();
  });
});
