// @vitest-environment jsdom

import { PHONE_LAYOUT_MEDIA } from "@/lib/phone-layout";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { ViewerToolbar, type ToolId } from "./viewer-toolbar";
import { ViewerModeProvider } from "./viewer-mode";

import { SelectionModeProvider, useSelectionMode } from "./selection/selection-mode";
import { resolve } from "node:path";

/** The mask a button must wear: the glyph's own file, held in the app, so it draws with no signal (W26). */
const glyph = (src: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(readFileSync(resolve(__dirname, `../../../public${src}`), "utf8"))}") center / contain no-repeat`;

function ImportedShapePick() {
  const { showImportedShape } = useSelectionMode();
  return <>
    <button onClick={() => showImportedShape("page-1", "shape-ellipse")}>Pick circle</button>
    <button onClick={() => showImportedShape("page-1", null)}>Clear picked mark</button>
  </>;
}

function ToolbarHarness() {
  const [activeTool, setActiveTool] = useState<ToolId>("pan");
  return (
    <ViewerToolbar
      activeTool={activeTool}
      onToolChange={setActiveTool}
      actions={<button type="button">Start</button>}
      nodeDock={<div data-testid="node-tool-row">Node types</div>}
    />
  );
}

function PortaledToolbarHarness() {
  const [portalTarget, setPortalTarget] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <ViewerToolbar
        activeTool="pen"
        onToolChange={() => undefined}
        subRowPortalTarget={portalTarget}
      />
      <div ref={setPortalTarget} data-testid="subrow-slot" />
    </>
  );
}

afterEach(cleanup);

describe("ViewerToolbar Survey layout", () => {
  it("reveals phone tools on request, remembers a far pick, and lets Back restore Pan", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === PHONE_LAYOUT_MEDIA, media: query,
      addEventListener() {}, removeEventListener() {},
    }));
    try {
      render(<ToolbarHarness />);
      const row = screen.getByTestId("viewer-tool-row").parentElement!;
      Object.defineProperties(row, { scrollWidth: { value: 816 }, clientWidth: { value: 286 } });
      row.getBoundingClientRect = () => new DOMRect(98, 0, 286, 44);
      const shapes = screen.getByRole("button", { name: "Shapes" });
      fireEvent.click(shapes);
      const slot = screen.getByTestId("viewer-set-tools").parentElement!;
      slot.getBoundingClientRect = () => new DOMRect(520 - row.scrollLeft, 0, 394, 44);
      const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await nextFrame();
      expect(row.scrollLeft).toBe(386);
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Rectangle");
      const arrow = screen.getByRole("button", { name: "Arrow" });
      arrow.getBoundingClientRect = () => new DOMRect(870 - row.scrollLeft, 0, 44, 44);
      fireEvent.click(arrow);
      fireEvent.click(screen.getByRole("button", { name: "Back to tool groups" }));
      expect(row.scrollLeft).toBe(0);
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Pan");
      fireEvent.click(shapes);
      await nextFrame();
      expect(row.scrollLeft).toBe(530);
      expect(document.activeElement).toBe(arrow);
      fireEvent.click(screen.getByRole("button", { name: "Pan" }));
      expect(row.scrollLeft).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("shows the picked imported shape's settings while only Select is lit, as in Survey", () => {
    render(
      <SelectionModeProvider isActive activeTool="select" onSelectTool={() => undefined}>
        <ViewerToolbar activeTool="select" onToolChange={() => undefined} />
        <ImportedShapePick />
      </SelectionModeProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Pick circle" }));
    expect(screen.getByRole("button", { name: "Ellipse" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Rectangle Select" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "Selection mode" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Clear picked mark" }));
    expect(screen.getByRole("group", { name: "Selection mode" })).toBeTruthy();
  });

  it("ports the sub tool row into the rail-bounded viewer slot", () => {
    render(<PortaledToolbarHarness />);
    const slot = screen.getByTestId("subrow-slot");
    const subRow = screen.getByTestId("viewer-tool-subrow");

    expect(subRow.parentElement).toBe(slot);
    // 36px, or 28 under Compact tool bar, as Survey's bars (KAL-999).
    expect(subRow.className).toContain("h-[var(--chrome-bar-h)]");
    expect(subRow.className).toContain("border-b");
    expect(subRow.className).toContain("overflow-x-auto");
    expect(subRow.className).toContain("overflow-y-hidden");
    expect(
      within(screen.getByTestId("viewer-toolbar")).queryByTestId(
        "viewer-tool-subrow",
      ),
    ).toBeNull();
  });

  it("opens Measure tools inline from the Measure group and arms each measure kind plus Page scale", () => {
    render(<ToolbarHarness />);
    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    expect(screen.queryByRole("button", { name: "Length" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Area" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Measure" }));
    const measureRow = screen.getByTestId("viewer-set-tools");
    expect(within(measureRow).getByRole("button", { name: "Page scale" })).toBeTruthy();
    for (const label of [
      "Length",
      "Area",
      "Perimeter",
    ]) {
      const button = within(measureRow).getByRole("button", { name: label });
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe("true");
    }
  });

  it("keeps tool names in the shared tooltip instead of the buttons", () => {
    render(<ToolbarHarness />);
    const shapeButton = screen.getByRole("button", { name: "Shapes" });
    expect(shapeButton.textContent).toBe("");
    expect(shapeButton.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Shapes");

    fireEvent.click(screen.getByRole("button", { name: "Draw" }));
    const penButton = screen.getByRole("button", { name: "Pen" });
    expect(penButton.textContent).toBe("");
    expect(penButton.closest("[data-tip]")?.getAttribute("data-tip")).toBe("Pen  P");
    expect(penButton.hasAttribute("title")).toBe(false);
  });

  it("uses Survey's live tool icons and fixed five-group icons", () => {
    render(<ToolbarHarness />);
    const selectIcon = screen
      .getByRole("button", { name: "Rectangle Select" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    const panIcon = screen
      .getByRole("button", { name: "Pan" })
      .querySelector<HTMLElement>("span[aria-hidden='true']");
    expect(selectIcon?.style.mask).toBe(glyph("/survey-icons/tools/select.svg"));
    expect(panIcon?.style.mask).toBe(glyph("/survey-icons/tools/pan.svg"));
    for (const [name, file] of [
      ["Draw", "draw-group"],
      ["Shapes", "shapes-group"],
      ["Text", "text-group"],
      ["Measure", "measure-group"],
      ["Insert", "insert-group"],
    ]) {
      expect(
        screen
          .getByRole("button", { name })
          .querySelector<HTMLElement>("span[aria-hidden='true']")?.style.mask,
      ).toBe(glyph(`/survey-icons/tools/${file}.svg`));
    }
    // The pinned tools buttons moved to the top bar and the bar's own +,
    // where Survey has them.
    expect(screen.queryByRole("button", { name: /pin current tool/i })).toBeNull();
  });

  it("keeps the five-group tool order and opens each group inline, as Survey does", () => {
    render(<ToolbarHarness />);
    const toolbar = screen.getByTestId("viewer-toolbar");
    const orderedLabels = [
      "Pan",
      "Rectangle Select",
      "Node",
      "Draw",
      "Shapes",
      "Text",
      "Measure",
      "Insert",
    ];
    const buttons = orderedLabels.map((label) =>
      within(toolbar).getByRole("button", { name: label }),
    );
    for (let index = 0; index < buttons.length - 1; index += 1) {
      expect(
        buttons[index].compareDocumentPosition(buttons[index + 1]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Draw" }));
    const drawRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(drawRow).getByRole("button", { name: "Pen" }),
    ).toBeTruthy();
    expect(
      within(drawRow).getByRole("button", { name: "Highlighter" }),
    ).toBeTruthy();
    expect(
      within(drawRow).getByRole("button", { name: "Eraser" }),
    ).toBeTruthy();
    expect(screen.getByTestId("annotation-tool-dock")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    const shapeRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(shapeRow).getByRole("button", { name: "Line" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Arrow" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Rectangle" }),
    ).toBeTruthy();
    expect(
      within(shapeRow).getByRole("button", { name: "Ellipse" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    const textRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(textRow).getByRole("button", { name: "Text" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Callout" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Highlight text" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Underline text" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Squiggle text" }),
    ).toBeTruthy();
    expect(
      within(textRow).getByRole("button", { name: "Strike through text" }),
    ).toBeTruthy();
    expect(within(textRow).queryByRole("button", { name: "Stamp" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Insert" }));
    const insertRow = screen.getByTestId("viewer-set-tools");
    expect(
      within(insertRow).getByRole("button", { name: "Stamp" }),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Node" }));
    expect(screen.getByTestId("node-tool-row")).toBeTruthy();
  });

  it("marks the toolbar as an inline-size container and applies full-bar centering classes in edit and readonly modes", () => {
    const { rerender } = render(<ToolbarHarness />);
    expect(
      screen.getByTestId("viewer-toolbar").classList.contains("viewer-toolbar-bar"),
    ).toBe(true);
    const editRow = screen.getByTestId("viewer-tool-row");
    expect(editRow.classList.contains("viewer-tool-groups")).toBe(true);
    expect(editRow.classList.contains("viewer-tool-groups--readonly")).toBe(false);

    rerender(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="select" onToolChange={() => undefined} />
      </ViewerModeProvider>,
    );
    expect(
      screen.getByTestId("viewer-toolbar").classList.contains("viewer-toolbar-bar"),
    ).toBe(true);
    const readonlyRow = screen.getByTestId("viewer-tool-row");
    expect(readonlyRow.classList.contains("viewer-tool-groups")).toBe(true);
    expect(readonlyRow.classList.contains("viewer-tool-groups--readonly")).toBe(true);
    expect(readonlyRow.classList.contains("mx-auto")).toBe(false);
  });

  it("centers Draw / Shapes / Text / Measure / Insert and readonly Pan / Select on the full bar (50cqi) without overlapping flanking slots", () => {
    const css = readFileSync(
      path.join(__dirname, "markup-chrome.css"),
      "utf8",
    );
    const barRule = css.match(/\.viewer-toolbar-bar\s*\{([^}]*)\}/)?.[1] ?? "";
    const editRule = css.match(/\.viewer-tool-groups\s*\{([^}]*)\}/)?.[1] ?? "";
    const readonlyRule =
      css.match(/\.viewer-tool-groups--readonly\s*\{([^}]*)\}/)?.[1] ?? "";

    expect(barRule).toContain("container-type: inline-size");
    // Off on a computer: Safari holds no place in a list while one is on screen.
    expect(css).toMatch(
      /not \(pointer: coarse\)\)[^{]*\{[^@]*\.viewer-toolbar-bar \{\s*container-type: normal;/,
    );
    expect(editRule).toContain("50cqi");
    expect(editRule).not.toContain("50%");

    const readPx = (rule: string, name: string) => {
      const match = rule.match(new RegExp(`${name}:\\s*(\\d+)px`));
      expect(match, `expected ${name} in CSS rule`).toBeTruthy();
      return Number(match![1]);
    };

    const edit = {
      leftInset: readPx(editRule, "--toolbar-left-inset"),
      anchorOffset: readPx(editRule, "--toolbar-anchor-offset"),
      reserveWidth: readPx(editRule, "--toolbar-reserve-width"),
    };
    const readonly = {
      leftInset: readPx(readonlyRule, "--toolbar-left-inset"),
      anchorOffset: readPx(readonlyRule, "--toolbar-anchor-offset"),
      reserveWidth: readPx(readonlyRule, "--toolbar-reserve-width"),
    };

    // Exact edit geometry: px-3 (12) + Undo/Redo (28+6+28) + grid gap-2 (8) = 82;
    // Pan/Select/Node (96) + divider (17) + Draw (28) + gap (6) + Shapes (28) + gap (6) + Text/2 (14) = 195;
    // through Insert (277) + divider (17) + 7 Shapes buttons (7*28 + 6*6 = 232) = 526.
    expect(edit).toEqual({
      leftInset: 82,
      anchorOffset: 195,
      reserveWidth: 526,
    });
    // Readonly geometry: px-3 (12) + grid gap-2 (8) = 20;
    // midpoint of Pan + Select (62 / 2) = 31; Pan + Select + 3 selection modes = 164.
    expect(readonly).toEqual({
      leftInset: 20,
      anchorOffset: 31,
      reserveWidth: 164,
    });

    // Evaluate CSS clamp(0, 50cqi - leftInset - anchorOffset, middleWidth - reserveWidth).
    const evaluate = (
      spec: typeof edit,
      barWidth: number,
      rightInset: number,
    ) => {
      const middleWidth = barWidth - spec.leftInset - rightInset;
      const preferred = barWidth / 2 - spec.leftInset - spec.anchorOffset;
      const upper = middleWidth - spec.reserveWidth;
      const marginStart = Math.max(0, Math.min(preferred, upper));
      const anchorCenter = spec.leftInset + marginStart + spec.anchorOffset;
      const reservedRight = spec.leftInset + marginStart + spec.reserveWidth;
      return { marginStart, anchorCenter, reservedRight, middleWidth };
    };

    // On a computer the grid centres the row, so no margin may push its last tools out of sight.
    expect(css).toMatch(
      /@media screen and \(min-device-width: 600px\) and \(min-device-height: 600px\), screen and \(not \(pointer: coarse\)\) and \(not \(hover: none\)\) and \(not \(\(any-pointer: coarse\) and \(\(max-device-aspect-ratio: 5\/9\) or \(min-device-aspect-ratio: 9\/5\)\)\)\) \{\s*\.viewer-tool-groups \{\s*margin-inline-start: 0;/,
    );

    // Wide edit widths (idle right cluster: Pin + Share + divider + Start ≈ 156px right inset).
    for (const width of [1440, 1280, 1024]) {
      const pos = evaluate(edit, width, 156);
      expect(pos.anchorCenter).toBe(width / 2);
      expect(pos.marginStart).toBeGreaterThanOrEqual(0);
      expect(pos.reservedRight).toBeLessThanOrEqual(width - 156);
    }

    // Narrow desktop & tablet clamp cleanly against right actions without crossing Undo/Redo.
    for (const width of [900, 768]) {
      const pos = evaluate(edit, width, 156);
      expect(pos.marginStart).toBeGreaterThanOrEqual(0);
      expect(pos.reservedRight).toBeLessThanOrEqual(width - 156);
    }

    // Phone width clamps to 0px so tools sit clear of Undo/Redo and scroll horizontally.
    const phone = evaluate(edit, 393, 156);
    expect(phone.marginStart).toBe(0);

    // Readonly desktop widths with a wide ~360px right banner stay centered on the page.
    for (const width of [1440, 1024]) {
      const pos = evaluate(readonly, width, 360);
      expect(pos.anchorCenter).toBe(width / 2);
      expect(pos.reservedRight).toBeLessThanOrEqual(width - 360);
    }
  });

  it("exposes Rectangle, Lasso, and Text Select clearly and exits Text Select when clicking the top-row Select button or Rectangle Select (#497)", () => {
    function SelectToolbarHarness() {
      const [activeTool, setActiveTool] = useState<ToolId>("select");
      return (
        <SelectionModeProvider
          isActive
          activeTool={activeTool}
          onSelectTool={() => setActiveTool("select")}
        >
          <ViewerToolbar activeTool={activeTool} onToolChange={setActiveTool} />
        </SelectionModeProvider>
      );
    }

    render(<SelectToolbarHarness />);
    const modeGroup = screen.getByRole("group", { name: "Selection mode" });
    const rectBtn = within(modeGroup).getByRole("button", { name: "Rectangle Select" });
    const lassoBtn = within(modeGroup).getByRole("button", { name: "Lasso Select" });
    const textBtn = within(modeGroup).getByRole("button", { name: "Text Select" });

    expect(rectBtn.getAttribute("aria-pressed")).toBe("true");
    expect(rectBtn.getAttribute("data-active")).toBe("true");
    expect(lassoBtn.getAttribute("aria-pressed")).toBe("false");
    expect(textBtn.getAttribute("aria-pressed")).toBe("false");

    // Pick Text Select explicitly: clearly highlighted.
    fireEvent.click(textBtn);
    expect(textBtn.getAttribute("aria-pressed")).toBe("true");
    expect(textBtn.getAttribute("data-active")).toBe("true");
    expect(rectBtn.getAttribute("aria-pressed")).toBe("false");

    // Clicking the top-row Select arrow exits Text Select back to Rectangle Select.
    fireEvent.click(screen.getByRole("button", { name: "Rectangle Select" }));
    expect(rectBtn.getAttribute("aria-pressed")).toBe("true");
    expect(rectBtn.getAttribute("data-active")).toBe("true");
    expect(textBtn.getAttribute("aria-pressed")).toBe("false");

    // Pick Text Select again, then switch back via Rectangle Select.
    fireEvent.click(textBtn);
    expect(textBtn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(rectBtn);
    expect(rectBtn.getAttribute("aria-pressed")).toBe("true");
    expect(textBtn.getAttribute("aria-pressed")).toBe("false");
  });
});
