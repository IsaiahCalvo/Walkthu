// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scaleFromPreset } from "@/lib/measure/measure-scale";
import type { AnnotationRecord } from "@/lib/walkthroughs";
import type { SheetEntry } from "./floor-rail-model";
const { comments } = vi.hoisted(() => ({
  comments: { people: [] as Array<{ id: string; name: string; email: null }>, userId: null as string | null },
}));
vi.mock("./comments/comments-store", () => ({ useAuthorNames: () => comments }));
const saveBlob = vi.hoisted(() => vi.fn());
vi.mock("./export-download", () => ({ saveBlob }));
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
    window.localStorage.clear();
  });

  it("draws a very long list a step at a time, and keeps a row through a change to another", async () => {
    vi.useFakeTimers();
    try {
      registerMarkupsLoader("w", async () => {});
      render(<MarkupsPanel walkthroughId="w" entries={[sheet("floor-1:0", 1), sheet("floor-1:1", 2)]} isActive onOpenMarkup={vi.fn()} />);
      const marks = (page: number) => Array.from({ length: 100 }, (_, i) => mark(`p${page}-${i}`, {}, page));
      const publish = (first: AnnotationRecord[]) =>
        act(() => publishMarkups("w", { "floor-1:0": first, "floor-1:1": marks(1) }, new Set()));
      publish(marks(0));
      const drawn = () => document.querySelectorAll("[data-markup-row]").length;
      expect(screen.getByTestId("markups-summary").textContent).toBe("200 annotations");
      expect(drawn()).toBe(60);
      for (let step = 0; step < 4; step++) await act(async () => vi.advanceTimersByTime(1));
      expect(drawn()).toBe(200);

      const kept = document.querySelector('[data-markup-row="p1-99"]');
      publish(marks(0).slice(1));
      expect(drawn()).toBe(199);
      expect(document.querySelector('[data-markup-row="p1-99"]')).toBe(kept);
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the maker out when nobody is named, as on a view link", () => {
    registerMarkupsLoader("w", async () => {});
    render(<MarkupsPanel walkthroughId="w" entries={[sheet("floor-1:0", 1)]} isActive onOpenMarkup={vi.fn()} />);
    act(() => publishMarkups("w", { "floor-1:0": [mark("a", {})] }, new Set()));
    expect(document.querySelector('[data-markup-row="a"]')!.textContent).not.toContain("Unknown");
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

    fireEvent.click(document.querySelector('[data-markup-kind-chip="measure"]')!);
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
  it("groups by page or person, and says who drew each mark", async () => {
    Object.assign(comments, { userId: "u1", people: [{ id: "u1", name: "Me Myself", email: null }, { id: "u2", name: "Ana", email: null }] });
    const show = () =>
      render(<MarkupsPanel walkthroughId="w" entries={[sheet("floor-1:0", 1), sheet("floor-1:1", 2)]} isActive onOpenMarkup={vi.fn()} />);
    const view = show();
    await act(async () => {
      publishMarkups(
        "w",
        {
          "floor-1:0": [{ ...mark("mine", {}), authorId: "u1" }, { ...mark("new", {}), authorId: "me" }],
          "floor-1:1": [{ ...mark("hers", {}, 1), authorId: "u2" }],
        },
        new Set(),
      );
    });
    const row = (id: string) => document.querySelector(`[data-markup-row="${id}"]`)?.textContent;
    const heads = () => [...document.querySelectorAll(".markups-panel__group-head")].map((head) => head.textContent);
    const pick = (field: string, option: string) => {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${field}`) }));
      fireEvent.click(screen.getByRole("option", { name: option }));
    };
    expect([row("mine"), row("new"), row("hers")]).toEqual(["PenYoup. 1", "PenYoup. 1", "PenAnap. 2"]);

    pick("Group by", "Group by page");
    expect(heads()).toEqual(["Page 12", "Page 21"]);
    expect(row("hers")).toBe("PenAna");
    pick("Group by", "Group by person");
    expect(heads()).toEqual(["Ana1", "You2"]);
    pick("Made by", "Ana");
    expect(screen.getByTestId("markups-summary").textContent).toBe("1 of 3 annotations");
    expect(row("mine")).toBeUndefined();

    view.unmount();
    show();
    expect(heads()).toEqual(["Ana1", "You2"]);
  });

  it("saves a list that Excel reads as UTF-8", async () => {
    registerMarkupsLoader("w", async () => {});
    render(<MarkupsPanel walkthroughId="w" entries={[sheet("floor-1:0", 1)]} isActive onOpenMarkup={vi.fn()} />);
    act(() => publishMarkups("w", { "floor-1:0": [mark("m1", { note: "Déplacer la caméra" })] }, new Set()));
    fireEvent.click(screen.getByRole("button", { name: "Save this list as CSV" }));
    const [blob, name] = saveBlob.mock.calls[0] as [Blob, string];
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect([name, ...bytes.slice(0, 3)]).toEqual(["annotations.csv", 0xef, 0xbb, 0xbf]);
  });

  it("says when some pages didn't load, and loads them on Try again", async () => {
    const loader = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error("HTTP 401")).mockResolvedValue();
    registerMarkupsLoader("w", loader);
    render(<MarkupsPanel walkthroughId="w" entries={[sheet("floor-1:0", 1)]} isActive onOpenMarkup={() => {}} />);
    act(() => publishMarkups("w", { "floor-1:0": [mark("a", {})] }, new Set()));
    await act(async () => {});
    expect(screen.getByTestId("markups-summary").textContent).toBe("1 annotation");
    expect(screen.getByRole("alert").textContent).toContain("Couldn’t load every page’s annotations.");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(loader).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
