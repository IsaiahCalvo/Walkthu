// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotesEngineState } from "@walkthrough/notes-engine";
import { NotesSelectionToolbar, NotesToolbar, NotesToolbarControls } from "./notes-toolbar";

const rect = (left = 120, top = 200, width = 80, height = 20) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect);
const originalRangeRect = Object.getOwnPropertyDescriptor(Range.prototype, "getBoundingClientRect");
const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
let roots: HTMLElement[] = [];
let coarse = false;
let selectedRect: DOMRect;

function state(patch: Partial<NotesEngineState> = {}): NotesEngineState {
  return {
    mode: "canvas", tool: "text", subTool: "body", selectionKind: "text", textKind: "body",
    canUndo: true, canRedo: false, zoom: 1, readOnly: false,
    style: { color: "#ff0000", width: 3, opacity: 1, fillColor: "#ffffff", fillOpacity: 0, lineStyle: "solid", arrowhead: "solid", arrowEnds: "end", eraserMode: "whole", eraserSize: 16, bold: false, italic: false, underline: false, strike: false },
    capabilities: { tools: { select: true, pan: true, text: true, table: true, shapes: true, draw: true, inline: true, "text-box": true, body: true, title: true, lists: true, bullet: true, number: true, check: true, rectangle: true, ellipse: true, line: true, arrow: true, pen: true, highlighter: true, eraser: true }, commands: { "insert-inline": true, "insert-body": true, "insert-title": true, "insert-text-box": true, "list-bullet": true, "list-number": true, "list-check": true, "table-insert": true, bold: true, italic: true, underline: true, strike: true, "align-left": true, "align-center": true, "align-right": true }, partialErase: true, media: false },
    ...patch,
  };
}

function handlers() {
  return { onTool: vi.fn(), onStyle: vi.fn(), onCommand: vi.fn() };
}

function editorSelection(collapsed = false) {
  const root = document.createElement("div");
  root.tabIndex = 0;
  const text = document.createElement("p");
  text.setAttribute("contenteditable", "true");
  text.tabIndex = 0;
  text.textContent = "Selected native text";
  root.append(text);
  document.body.append(root);
  roots.push(root);
  text.focus();
  const range = document.createRange();
  range.setStart(text.firstChild!, 0);
  range.setEnd(text.firstChild!, collapsed ? 0 : text.textContent.length);
  document.getSelection()!.removeAllRanges();
  document.getSelection()!.addRange(range);
  return { root, text, range };
}

function canvasSelection(collapsed = false) {
  const fixture = editorSelection(collapsed);
  const section = document.createElement("section"); section.setAttribute("data-notes-document", "isolated-canvas");
  const header = document.createElement("header"); header.textContent = "Notes tools";
  const shell = document.createElement("div"); shell.style.position = "relative";
  fixture.root.setAttribute("data-notes-engine-host", "");
  shell.append(fixture.root); section.append(header, shell); document.body.append(section); roots.push(section);
  fixture.text.focus();
  const range = document.createRange();
  range.setStart(fixture.text.firstChild!, 0);
  range.setEnd(fixture.text.firstChild!, collapsed ? 0 : fixture.text.textContent!.length);
  document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(range);
  return { ...fixture, range, section, shell };
}

function measureCanvas(fixture: ReturnType<typeof canvasSelection>, bounds = rect(400, 260, 320, 400), toolbarHeight = 40) {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this === fixture.section) return rect(bounds.left, 100, bounds.width, bounds.bottom - 100);
    if (this === fixture.root || this === fixture.shell || this.hasAttribute("data-notes-selection-layer")) return bounds;
    if (this.getAttribute("aria-label") === "Selected text formatting") {
      const compact = this.dataset.notesSelectionLayout !== "full";
      const width = this.dataset.notesSelectionLayout === "marks" ? 220 : this.querySelector('[aria-label="Text style"]') ? 132 : 56;
      return rect(bounds.left + (Number.parseFloat(this.style.left) || 0), bounds.top + (Number.parseFloat(this.style.top) || 0), compact ? width : 278, compact ? 52 : toolbarHeight);
    }
    if (this.tagName === "BUTTON" && this.closest('[aria-label="Selected text formatting"]')) {
      const toolbar = this.closest<HTMLElement>('[aria-label="Selected text formatting"]')!;
      const buttons = [...toolbar.querySelectorAll("button")];
      const left = buttons.slice(0, buttons.indexOf(this as HTMLButtonElement)).reduce((sum, button) => sum + (button.getAttribute("aria-label") === "Text style" ? 76 : coarse ? 44 : 32), 6);
      return rect(bounds.left + (Number.parseFloat(toolbar.style.left) || 0) + left, bounds.top + (Number.parseFloat(toolbar.style.top) || 0) + 4, this.getAttribute("aria-label") === "Text style" ? 76 : coarse ? 44 : 32, coarse ? 44 : 34);
    }
    if (this.hasAttribute("data-notes-selection-owner")) return rect(0, 0, 126, 90);
    return rect(0, 0, 0, 0);
  });
}

function preserveChromeControlFocus(editorRoot: HTMLElement) {
  const nativeFocus = HTMLElement.prototype.focus;
  const selection = editorRoot.ownerDocument.getSelection()!;
  const nativeRestore = selection.setBaseAndExtent.bind(selection);
  vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, options) {
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection;
    const keepRange = this.closest("[data-notes-selection-owner]") && anchorNode && focusNode && editorRoot.contains(anchorNode) && editorRoot.contains(focusNode);
    nativeFocus.call(this, options);
    if (keepRange && anchorNode && focusNode) nativeRestore(anchorNode, anchorOffset, focusNode, focusOffset);
  });
}

beforeEach(() => {
  coarse = false;
  selectedRect = rect();
  vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query === "(pointer: coarse)" && coarse, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 0));
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
  Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => selectedRect });
});

afterEach(() => {
  cleanup();
  document.getSelection()?.removeAllRanges();
  roots.forEach(root => root.remove()); roots = [];
  if (originalRangeRect) Object.defineProperty(Range.prototype, "getBoundingClientRect", originalRangeRect);
  else Reflect.deleteProperty(Range.prototype, "getBoundingClientRect");
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("icon-only Notes tools", () => {
  it("keeps action names in shared tooltips and menu labels in the menu", async () => {
    const callbacks = handlers();
    render(<NotesToolbar state={state()} {...callbacks} />);
    for (const label of ["Select", "Pan", "Text", "Shapes", "Draw", "Checklist", "Text box", "More insert options"]) {
      const button = screen.getByRole("button", { name: label });
      expect(button.textContent).toBe("");
      expect(button.getAttribute("title")).toBeNull();
      fireEvent.pointerOver(button, { pointerType: "mouse" });
      expect(screen.getByRole("tooltip").textContent).toBe(label);
      fireEvent.mouseLeave(button);
      await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    }
    fireEvent.click(screen.getByRole("button", { name: "More insert options" }));
    expect(screen.getByRole("menuitem", { name: "Table" }).textContent).toBe("Table");
  });
  it("keeps formatting labels inside the short canvas below the editor chrome", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute("data-notes-selection-layer")) return rect(400, 250, 240, 70);
      if (this.hasAttribute("data-notes-document")) return rect(400, 100, 240, 400);
      if (this.getAttribute("role") === "tooltip") return rect(0, 0, 95, 28);
      return rect(440, 260, 32, 32);
    });
    render(<section data-notes-document="short-canvas"><div data-notes-selection-layer>
      <NotesToolbarControls state={state()} onUndo={vi.fn()} onRedo={vi.fn()} onZoom={vi.fn()} onFit={vi.fn()} />
    </div></section>);
    const undo = screen.getByRole("button", { name: "Undo" });
    // Model the browser's keyboard focus-visible state explicitly in jsdom.
    const matches = undo.matches.bind(undo);
    vi.spyOn(undo, "matches").mockImplementation(selector => selector === ":focus-visible" || matches(selector));
    fireEvent.keyDown(document.body, { key: "Tab" });
    act(() => undo.focus());
    const tooltip = screen.getByRole("tooltip");
    expect(Number.parseFloat(tooltip.style.top)).toBeGreaterThanOrEqual(254);
    expect(Number.parseFloat(tooltip.style.top) + 28).toBeLessThanOrEqual(316);
  });

});

describe("One-canvas Notes chrome", () => {
  const calloutState=(patch:Partial<NotesEngineState>={})=>{
    const value=state(patch);value.capabilities.tools.callout=true;value.capabilities.commands["edit-text"]=true;return value;
  };
  it("places Callout beside Text box within the existing Text family",()=>{
    const events=handlers();render(<NotesToolbar state={calloutState({selectionKind:"none",textKind:undefined,subTool:null})} {...events}/>);
    const primary=screen.getByRole("toolbar",{name:"Notes tools"});expect(within(primary).queryByRole("button",{name:"Callout"})).toBeNull();
    expect(within(screen.getByRole("toolbar",{name:"Text tools and settings"})).getAllByRole("button").map(button=>button.getAttribute("aria-label"))).toEqual(["Checklist","Text box","Callout","More insert options"]);
    fireEvent.click(screen.getByRole("button",{name:"Callout"}));expect(events.onTool).toHaveBeenCalledExactlyOnceWith("text","callout");
  });
  it("nests the callout palette left of a divider and appearance settings",()=>{
    const events=handlers();render(<NotesToolbar state={calloutState({subTool:"callout",selectionKind:"none",textKind:undefined})} {...events}/>);
    const row=screen.getByRole("toolbar",{name:"Text tools and settings"}),settings=within(row).getByRole("group",{name:"Tool settings"});
    expect(row.children[0].contains(screen.getByRole("button",{name:"Callout"}))).toBe(true);
    expect(row.children[1].getAttribute("aria-hidden")).toBe("true");expect(row.children[2]).toBe(settings);
    expect(screen.getByRole("button",{name:"Callout"}).getAttribute("aria-pressed")).toBe("true");
    expect(row.style.getPropertyValue("--tool-count")).toBe("4");
    expect(within(settings).getByRole("button",{name:"Fill and border colors"})).toBeTruthy();
    expect(within(settings).getByRole("button",{name:"Stroke width: 3 pt"})).toBeTruthy();
    fireEvent.click(within(settings).getByRole("button",{name:"Callout pointer style"}));
    expect(screen.queryByRole("group",{name:"Arrow ends"})).toBeNull();
    fireEvent.click(screen.getByRole("option",{name:"Open"}));expect(events.onStyle).toHaveBeenCalledWith({arrowhead:"open"});
  });
  it("keeps a selected callout leader in Text with an explicit edit action",()=>{
    const events=handlers();render(<NotesToolbar state={calloutState({tool:"select",subTool:null,selectionKind:"shape",contextTool:"text",selectedSubTool:"callout",textKind:"callout"})} {...events}/>);
    expect(screen.getByRole("toolbar",{name:"Text tools and settings"})).toBeTruthy();
    expect(screen.queryByRole("toolbar",{name:"Shape tools and settings"})).toBeNull();
    expect(screen.getByRole("button",{name:"Text"}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button",{name:"Edit text"}));expect(events.onCommand).toHaveBeenCalledWith("edit-text");
  });
  it("withholds callout creation when unsupported or readonly",()=>{
    const events=handlers(),view=render(<NotesToolbar state={state()} {...events}/>);expect(screen.queryByRole("button",{name:"Callout"})).toBeNull();
    view.rerender(<NotesToolbar state={calloutState({readOnly:true,subTool:"callout"})} {...events}/>);expect(screen.queryByRole("button",{name:"Callout"})).toBeNull();expect(screen.queryByRole("group",{name:"Tool settings"})).toBeNull();
  });
  it("shows history and zoom without a document/canvas mode selector", () => {
    const props = { state: state(), onUndo: vi.fn(), onRedo: vi.fn(), onZoom: vi.fn(), onFit: vi.fn(), onModeChange: vi.fn() };
    render(<NotesToolbarControls {...props} showMode />);
    expect(screen.queryByRole("button", { name: "Document view" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Canvas view" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(props.onUndo).toHaveBeenCalledOnce();
    expect(props.onZoom).toHaveBeenCalledWith(1.2);
    expect(props.onModeChange).not.toHaveBeenCalled();
  });

  it("keeps readonly history disabled while canvas zoom remains available", () => {
    const props = { state: state({ readOnly: true }), onUndo: vi.fn(), onRedo: vi.fn(), onZoom: vi.fn(), onFit: vi.fn() };
    render(<NotesToolbarControls {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo" }));
    fireEvent.click(screen.getByRole("button", { name: "Fit content" }));
    expect(props.onUndo).not.toHaveBeenCalled();
    expect(props.onRedo).not.toHaveBeenCalled();
    expect(props.onFit).toHaveBeenCalledOnce();
  });

  it("makes Text direct writing and keeps insertion choices separate from contextual formatting", () => {
    const events = handlers();
    render(<NotesToolbar state={state()} {...events} />);
    expect(within(screen.getByRole("toolbar", { name: "Notes tools" })).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual(["Select", "Pan", "Text", "Shapes", "Draw"]);
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    expect(events.onTool).toHaveBeenCalledExactlyOnceWith("text");
    for (const name of ["Text box", "Checklist", "More insert options"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    for (const name of ["Inline", "Body", "Title", "Lists", "Table", "Bold", "Italic", "Underline", "Strikethrough"]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("group", { name: "Tool settings" })).toBeNull();
  });

  it.each([
    ["Draw", "draw", "pen"],
    ["Shapes", "shapes", "rectangle"],
    ["Pan", "pan", null],
  ] as const)("shows explicit %s as active while a prior text editing context remains", (label, tool, subTool) => {
    render(<NotesToolbar state={state({ tool, subTool, contextTool: "text", selectionKind: "text" })} {...handlers()} />);
    const tools = within(screen.getByRole("toolbar", { name: "Notes tools" })).getAllByRole("button");
    expect(tools.filter(button => button.getAttribute("aria-pressed") === "true").map(button => button.getAttribute("aria-label"))).toEqual([label]);
    if (tool === "draw" || tool === "shapes") {
      expect(screen.getByRole("toolbar", { name: tool === "draw" ? "Drawing tools and settings" : "Shape tools and settings" })).toBeTruthy();
    } else {
      expect(screen.getAllByRole("toolbar")).toHaveLength(1);
    }
  });

  it("removes empty settings rows when native tools switch to Select or Pan", () => {
    const events = handlers();
    const view = render(<NotesToolbar state={state({ tool: "shapes", subTool: "ellipse" })} {...events} />);
    const row = view.container.querySelector("[data-notes-secondary-row]")!;
    expect(row.getAttribute("role")).toBe("toolbar");
    for (const tool of ["select", "pan"] as const) {
      view.rerender(<NotesToolbar state={state({ tool, subTool: null })} {...events} />);
      expect(view.container.querySelector("[data-notes-secondary-row]")).toBe(row);
      expect(row.childElementCount).toBe(0);
      expect(row.getAttribute("aria-hidden")).toBe("true");
      expect((row as HTMLElement).hidden).toBe(true);
      expect(row.hasAttribute("role")).toBe(false);
      expect(screen.getAllByRole("toolbar")).toHaveLength(1);
    }
    const css = readFileSync("src/components/notes/notes-toolbar.module.css", "utf8");
    expect(css).toMatch(/\.secondary\[hidden\]\s*\{\s*display:\s*none\s*;/);
    view.rerender(<NotesToolbar state={state({ tool: "text" })} {...events} />);
    expect((row as HTMLElement).hidden).toBe(false);
  });

  it("keeps the compact zoom control focused on navigation without instruction text", () => {
    const props = { state: state(), onUndo: vi.fn(), onRedo: vi.fn(), onZoom: vi.fn(), onFit: vi.fn(), onHome: vi.fn() };
    render(<NotesToolbarControls {...props} compactZoom />);
    expect(screen.queryByRole("button", { name: "Zoom in" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Canvas zoom" }));
    const menu = screen.getByRole("dialog", { name: "Canvas zoom" });
    expect(menu.closest("[data-notes-shortcut-scope]")).toBeTruthy();
    expect(menu.querySelector("p")).toBeNull();
    fireEvent.click(within(menu).getByRole("button", { name: "Zoom in" }));
    fireEvent.click(within(menu).getByRole("button", { name: "Fit content" }));
    fireEvent.click(within(menu).getByRole("button", { name: "Go to start" }));
    expect(props.onZoom).toHaveBeenCalledWith(1.2);
    expect(props.onFit).toHaveBeenCalledOnce();
    expect(props.onHome).toHaveBeenCalledOnce();
  });

  it("reflects actual checklist history state rather than a stale armed tool", () => {
    const view = render(<NotesToolbar state={state({ subTool: "check", textKind: "number" })} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Checklist" }).getAttribute("aria-pressed")).toBe("false");
    view.rerender(<NotesToolbar state={state({ subTool: "check", textKind: "check" })} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Checklist" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "Tool settings" })).toBeNull();
  });

  it("creates or converts a checklist with one selection-aware action", () => {
    const events = handlers();
    render(<NotesToolbar state={state()} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: "Checklist" }));
    expect(events.onCommand).toHaveBeenCalledExactlyOnceWith("list-check");
    expect(events.onTool).not.toHaveBeenCalled();
  });

  it("arms independent textbox and table placement without immediate insertion", () => {
    const events = handlers();
    render(<NotesToolbar state={state()} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: "Text box" }));
    expect(events.onTool).toHaveBeenCalledExactlyOnceWith("text", "text-box");
    fireEvent.click(screen.getByRole("button", { name: "More insert options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Table" }));
    expect(events.onTool).toHaveBeenLastCalledWith("table", "inline");
    expect(events.onCommand).not.toHaveBeenCalled();
  });

  it("keeps other lists in the secondary insertion menu", () => {
    const events = handlers();
    render(<NotesToolbar state={state()} {...events} />);
    expect(screen.queryByRole("button", { name: "Bullet" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: "More insert options" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Bullet list" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Number list" }));
    expect(events.onCommand).toHaveBeenCalledExactlyOnceWith("list-number");
    expect(events.onTool).not.toHaveBeenCalled();
  });

  it("uses native selected-column width and scopes its portaled menu", () => {
    const events = handlers();
    const base = state();
    const model = state({ tool: "table", subTool: null, selectionKind: "table", tableColumnWidth: 123.5,
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands, "table-column-width": true } } });
    render(<NotesToolbar state={model} {...events} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "Column width: 123.5 px" }), { key: "ArrowDown" });
    expect(screen.getByRole("option", { name: "123.5 px" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("listbox").closest("[data-notes-shortcut-scope]")).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "180 px" }));
    expect(events.onCommand).toHaveBeenCalledExactlyOnceWith("table-column-width", { width: 180 });
  });

  it("shows selected-table controls automatically without a primary Table tool", () => {
    const events = handlers();
    const base = state();
    render(<NotesToolbar state={state({ tool: "select", subTool: null, selectionKind: "table", tableColumnWidth: 180,
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands, "table-row-below": true, "table-column-right": true, "table-column-width": true } } })} {...events} />);
    expect(screen.getByRole("group", { name: "Tool settings" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Place table" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Table" })).toBeNull();
    expect(screen.getByRole("button", { name: "Column width: 180 px" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Row, column and cell options" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add row below" }));
    fireEvent.click(screen.getByRole("button", { name: "Add column right" }));
    expect(events.onCommand.mock.calls).toEqual([["table-row-below"], ["table-column-right"]]);
    expect(events.onTool).not.toHaveBeenCalled();
  });

  it.each([
    ["table", "Draw", "draw", null, "Drawing tools and settings", "Pen", "pen"],
    ["table", "Shapes", "shapes", null, "Shape tools and settings", "Rectangle", "rectangle"],
    ["shape", "Text", "text", "body", "Shape tools and settings", null, null],
    ["shape", "Pan", "pan", null, "Shape tools and settings", null, null],
    ["ink", "Shapes", "shapes", null, "Shape tools and settings", "Rectangle", "rectangle"],
    ["note", "Draw", "draw", null, "Drawing tools and settings", "Pen", "pen"],
    ["note", "Pan", "pan", null, "Text tools and settings", null, null],
    ["note", "Text", "text", "body", "Text tools and settings", "Text box", "text-box"],
  ] as const)("opens explicit %s -> %s tools while the old object selection remains", (selectionKind, label, tool, subTool, rowLabel, creationLabel, child) => {
    const events = handlers(); const base = state();
    const selected = state({ tool: "select", subTool: null, selectionKind,
      contextTool: selectionKind === "table" ? "table" : selectionKind === "shape" ? "shapes" : selectionKind === "ink" ? "draw" : "text",
      selectedSubTool: selectionKind === "shape" ? "arrow" : selectionKind === "ink" ? "pen" : null, tableColumnWidth: 180,
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands, "edit-text": selectionKind === "note",
        "table-row-below": selectionKind === "table", "table-column-right": selectionKind === "table", "table-column-width": selectionKind === "table" } } });
    const view = render(<NotesToolbar state={selected} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(events.onTool).toHaveBeenCalledExactlyOnceWith(tool);
    view.rerender(<NotesToolbar state={{ ...selected, tool, subTool }} {...events} />);
    const primary = within(screen.getByRole("toolbar", { name: "Notes tools" })).getAllByRole("button");
    expect(primary.filter(button => button.getAttribute("aria-pressed") === "true").map(button => button.getAttribute("aria-label"))).toEqual([label]);
    expect(screen.queryByRole("button", { name: "Column width: 180 px" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Row, column and cell options" })).toBeNull();
    if (selectionKind === "note" && (tool === "text" || tool === "pan")) expect(screen.getByRole("button", { name: "Edit text" })).toBeTruthy();
    else expect(screen.queryByRole("button", { name: "Edit text" })).toBeNull();
    if (rowLabel) {
      const row = screen.getByRole("toolbar", { name: rowLabel });
      if (creationLabel && child) {
        fireEvent.click(within(row).getByRole("button", { name: creationLabel }));
        expect(events.onTool).toHaveBeenLastCalledWith(tool, child);
      } else {
        for (const name of ["Rectangle", "Pen", "Text box", "Checklist"]) expect(within(row).queryByRole("button", { name })).toBeNull();
      }
    } else {
      expect(screen.getAllByRole("toolbar")).toHaveLength(1);
    }
    expect(events.onCommand).not.toHaveBeenCalled();
  });

  it.each([
    ["pan", null, "Pan", "shape", "Shape tools and settings"],
    ["pan", null, "Pan", "ink", "Drawing tools and settings"],
    ["pan", null, "Pan", "table", "Table tools and settings"],
    ["text", "body", "Text", "shape", "Shape tools and settings"],
    ["text", "body", "Text", "ink", "Drawing tools and settings"],
    ["text", "body", "Text", "table", "Table tools and settings"],
  ] as const)("exposes %s/%s (%s) selected %s controls in %s", (tool, subTool, label, selectionKind, rowLabel) => {
    const events = handlers(); const base = state();
    render(<NotesToolbar state={state({ tool, subTool, selectionKind,
      contextTool: selectionKind === "shape" ? "shapes" : selectionKind === "ink" ? "draw" : "table",
      selectedSubTool: selectionKind === "shape" ? "arrow" : selectionKind === "ink" ? "pen" : null, tableColumnWidth: 180,
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands,
        "table-row-below": selectionKind === "table", "table-column-right": selectionKind === "table", "table-column-width": selectionKind === "table" } } })} {...events} />);
    expect(screen.getByRole("button", { name: label }).getAttribute("aria-pressed")).toBe("true");
    const row = screen.getByRole("toolbar", { name: rowLabel });
    expect(within(row).queryByRole("button", { name: "Rectangle" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Pen" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Text box" })).toBeNull();
    expect(within(row).queryByRole("button", { name: "Checklist" })).toBeNull();
    if (selectionKind === "table") {
      fireEvent.click(within(row).getByRole("button", { name: "Column width: 180 px" }));
      fireEvent.click(screen.getByRole("option", { name: "240 px" }));
      expect(events.onCommand).toHaveBeenCalledExactlyOnceWith("table-column-width", { width: 240 });
    } else {
      fireEvent.click(within(row).getByRole("button", { name: "Stroke width: 3 pt" }));
      fireEvent.click(screen.getByRole("option", { name: "4 pt" }));
      expect(events.onStyle).toHaveBeenCalledExactlyOnceWith({ width: 4 });
    }
    expect(events.onTool).not.toHaveBeenCalled();
  });

  it.each(["shape", "ink", "table"] as const)("keeps armed Text box creation above a retained %s selection", selectionKind => {
    const events = handlers(); const base = state();
    render(<NotesToolbar state={state({ tool: "text", subTool: "text-box", selectionKind,
      contextTool: selectionKind === "shape" ? "shapes" : selectionKind === "ink" ? "draw" : "table",
      selectedSubTool: selectionKind === "shape" ? "arrow" : selectionKind === "ink" ? "pen" : null, tableColumnWidth: 180,
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands,
        "table-row-below": selectionKind === "table", "table-column-width": selectionKind === "table" } } })} {...events} />);
    const row = screen.getByRole("toolbar", { name: "Text tools and settings" });
    const textBox = within(row).getByRole("button", { name: "Text box" });
    expect(textBox.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Text" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("group", { name: "Tool settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stroke width: 3 pt" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Column width: 180 px" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit text" })).toBeNull();
    fireEvent.click(textBox);
    expect(events.onTool).toHaveBeenCalledExactlyOnceWith("text", "text-box");
    expect(events.onStyle).not.toHaveBeenCalled();
    expect(events.onCommand).not.toHaveBeenCalled();
  });

  it.each(["shape", "ink"] as const)("keeps armed Table placement above a retained %s selection", selectionKind => {
    const events = handlers();
    render(<NotesToolbar state={state({ tool: "table", subTool: "inline", selectionKind,
      contextTool: selectionKind === "shape" ? "shapes" : "draw",
      selectedSubTool: selectionKind === "shape" ? "arrow" : "pen" })} {...events} />);
    expect(screen.getAllByRole("toolbar")).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Tool settings" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stroke width: 3 pt" })).toBeNull();
    expect(events.onTool).not.toHaveBeenCalled();
    expect(events.onStyle).not.toHaveBeenCalled();
    expect(events.onCommand).not.toHaveBeenCalled();
  });

  it.each([
    ["Shapes", "shapes", "rectangle", "shape", "Fill and border colors", "Rectangle"],
    ["Draw", "draw", "pen", "ink", "Custom color", "Pen"],
  ] as const)("shows selected-object formatting automatically before opening %s from Select", (label, tool, child, selectionKind, paintLabel, creationLabel) => {
    const events = handlers();
    const view = render(<NotesToolbar state={state({ tool: "select", subTool: null, selectionKind })} {...events} />);
    expect(screen.getByRole("button", { name: "Stroke width: 3 pt" })).toBeTruthy();
    expect(screen.getByRole("button", { name: paintLabel })).toBeTruthy();
    expect(screen.queryByRole("button", { name: creationLabel })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(events.onTool).toHaveBeenCalledExactlyOnceWith(tool);
    view.rerender(<NotesToolbar state={state({ tool, subTool: child, selectionKind })} {...events} />);
    expect(screen.getByRole("group", { name: "Tool settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stroke width: 3 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "4 pt" }));
    expect(events.onStyle).toHaveBeenLastCalledWith({ width: 4 });
    fireEvent.click(screen.getByRole("button", { name: paintLabel }));
    fireEvent.click(within(screen.getByRole("group", { name: "Preset colors" })).getByRole("button", { name: "#0000ff" }));
    expect(events.onStyle).toHaveBeenLastCalledWith({ color: "#0000ff", opacity: 1 });
    expect(events.onTool).toHaveBeenCalledOnce();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: creationLabel }));
    expect(events.onTool).toHaveBeenLastCalledWith(tool, child);
    expect(events.onCommand).not.toHaveBeenCalled();
  });

  it.each([["Shapes", "shapes", "rectangle"], ["Draw", "draw", "pen"]] as const)("still opens full %s creation choices when nothing is selected", (label, tool, child) => {
    render(<NotesToolbar state={state({ tool, subTool: child, selectionKind: "none" })} {...handlers()} />);
    expect(screen.getByRole("group", { name: "Tool settings" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(screen.queryByRole("group", { name: "Tool settings" })).toBeNull();
    expect(screen.getByRole("button", { name: tool === "shapes" ? "Rectangle" : "Pen" })).toBeTruthy();
  });

  it("uses the selected primitive subtype while another creation tool is active", () => {
    const view = render(<NotesToolbar state={state({ tool: "draw", subTool: "eraser", selectionKind: "ink", selectedSubTool: "pen" })} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Stroke width: 3 pt" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Eraser size: 16 pt" })).toBeNull();
    view.rerender(<NotesToolbar state={state({ tool: "select", subTool: null, selectionKind: "shape", selectedSubTool: "arrow" })} {...handlers()} />);
    expect(screen.getByRole("button", { name: "Line and arrow styles" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Border color" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fill and border colors" })).toBeNull();
  });

  it("offers explicit editing for a selected text object without redirecting to flowing writing", () => {
    const events = handlers(); const base = state();
    render(<NotesToolbar state={state({ tool: "select", subTool: null, contextTool: "text", selectionKind: "note",
      capabilities: { ...base.capabilities, commands: { ...base.capabilities.commands, "edit-text": true } } })} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit text" }));
    expect(events.onCommand).toHaveBeenCalledExactlyOnceWith("edit-text");
    expect(within(screen.getByRole("group", { name: "Text actions" })).getByRole("button", { name: "Edit text" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add row below" })).toBeNull();
    expect(events.onTool).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "More insert options" })).toBeNull();
    expect(screen.getByRole("button", { name: "Text" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Select" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("does not expose mutating creation choices in readonly mode", () => {
    const events = handlers();
    render(<NotesToolbar state={state({ readOnly: true })} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    expect(events.onTool).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Body" })).toBeNull();
  });

  it("supports keyboard tool navigation and scopes the color popup", () => {
    const events = handlers();
    const view = render(<NotesToolbar state={state()} {...events} />);
    const select = screen.getByRole("button", { name: "Select" }); select.focus();
    fireEvent.keyDown(select, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Pan" }));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Draw" }));
    view.rerender(<NotesToolbar state={state({ tool: "draw", subTool: "pen" })} {...events} />);
    fireEvent.click(screen.getByRole("button", { name: "Custom color" }));
    expect(document.querySelector("[data-notes-color-picker][data-notes-shortcut-scope]")).toBeTruthy();
  });

  it("moves an open settings popup only when the persistent dialog becomes modal", async () => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", ""); document.body.append(dialog); roots.push(dialog);
    render(<NotesToolbar state={state({ tool: "draw", subTool: "pen" })} {...handlers()} />, { container: dialog });
    fireEvent.click(screen.getByRole("button", { name: "Stroke width: 3 pt" }));
    expect(screen.getByRole("listbox").parentElement?.parentElement).toBe(document.body);
    dialog.setAttribute("data-notes-expanded", "");
    await waitFor(() => expect(screen.getByRole("listbox").parentElement?.parentElement).toBe(dialog));
    dialog.removeAttribute("data-notes-expanded");
    await waitFor(() => expect(screen.getByRole("listbox").parentElement?.parentElement).toBe(document.body));
  });

  it("continues an interrupted icon movement from its visible position on a straight path", () => {
    let glyphX = 100; let transform = "none";
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-motion-key") ? rect(glyphX, 0, 18, 18) : rect(0, 0, 320, 47);
    });
    vi.stubGlobal("getComputedStyle", () => ({ transform }));
    const animate = vi.fn<(frames: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => { cancel: () => void }>(() => ({ cancel: vi.fn() }));
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
    const view = render(<NotesToolbar state={state()} {...handlers()} />);
    glyphX = 40;
    view.rerender(<NotesToolbar state={state({ subTool: "check", textKind: "check" })} {...handlers()} />);
    const first = animate.mock.results.map(result => result.value);
    transform = "matrix(1, 0, 0, 1, 30, 0)";
    view.rerender(<NotesToolbar state={state({ subTool: "number", textKind: "number" })} {...handlers()} />);
    expect(first).toHaveLength(2);
    for (const animation of first) expect(animation.cancel).toHaveBeenCalledOnce();
    for (const [frames] of animate.mock.calls.slice(2)) expect(frames).toEqual([{ transform: "translate(30px, 0px)" }, { transform: "translate(0, 0)" }]);
  });

  it("does not animate icon movement when reduced motion is requested", () => {
    let glyphX = 100;
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" }));
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute("data-motion-key") ? rect(glyphX, 0, 18, 18) : rect(0, 0, 320, 47);
    });
    const animate = vi.fn<(frames: Keyframe[] | PropertyIndexedKeyframes | null, options?: number | KeyframeAnimationOptions) => { cancel: () => void }>(() => ({ cancel: vi.fn() }));
    Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
    const view = render(<NotesToolbar state={state()} {...handlers()} />);
    glyphX = 40;
    view.rerender(<NotesToolbar state={state({ subTool: "check", textKind: "check" })} {...handlers()} />);
    expect(animate).not.toHaveBeenCalled();
  });
});

describe("Canvas selected-text formatting", () => {
  it("follows expansion of the same native editor without losing its selected text", async () => {
    const { root, text, range } = editorSelection();
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", ""); document.body.append(dialog); roots.push(dialog); dialog.append(root);
    text.focus(); range.selectNodeContents(text);
    document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(range);
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    const layer = screen.getByRole("toolbar", { name: "Selected text formatting" }).closest("[data-notes-selection-layer]");
    expect(layer?.parentElement).toBe(dialog);
    dialog.setAttribute("data-notes-expanded", "");
    await waitFor(() => expect(screen.getByRole("toolbar", { name: "Selected text formatting" }).closest("[data-notes-selection-layer]")).toBe(layer));
    dialog.removeAttribute("data-notes-expanded");
    await waitFor(() => expect(screen.getByRole("toolbar", { name: "Selected text formatting" }).closest("[data-notes-selection-layer]")).toBe(layer));
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("uses native text selection and preserves it through formatting", () => {
    const { root } = editorSelection(); const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={onCommand} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    expect(toolbar.hasAttribute("data-notes-shortcut-scope")).toBe(true);
    fireEvent.click(within(toolbar).getByRole("button", { name: "Bold" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it.each([false, true])("preserves backward selection through formatting, menu focus and editing return (multiple blocks: %s)", async multiple => {
    const { root, text } = editorSelection();
    const start = text.firstChild!;
    let end = start;
    if (multiple) {
      const next = text.cloneNode(false) as HTMLElement;
      next.textContent = "Second native paragraph";
      root.append(next); end = next.firstChild!;
    }
    const anchorOffset = multiple ? 6 : 14;
    const focusOffset = 3;
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(end, anchorOffset, start, focusOffset);
    const selectedText = selection.toString();
    const expectDirection = () => {
      expect(selection.anchorNode).toBe(end);
      expect(selection.anchorOffset).toBe(anchorOffset);
      expect(selection.focusNode).toBe(start);
      expect(selection.focusOffset).toBe(focusOffset);
      expect(selection.toString()).toBe(selectedText);
    };
    const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state({ selectionKind: multiple ? "multiple" : "text" })} editorRoot={root} onCommand={onCommand} />);
    fireEvent.click(screen.getByRole("button", { name: "Bold" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expectDirection();
    fireEvent.keyDown(screen.getByRole("button", { name: "Text style" }), { key: "ArrowDown" });
    selection.removeAllRanges(); fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("option", { name: "Body" })));
    fireEvent.click(screen.getByRole("option", { name: "Heading" }));
    expect(onCommand).toHaveBeenLastCalledWith("insert-title");
    expectDirection();
    fireEvent.keyDown(screen.getByRole("button", { name: "Text style" }), { key: "Escape" });
    expect(document.activeElement).toBe(text);
    expectDirection();
  });

  it.each([false, true])("keeps keyboard controls focused when restoring a backward range focuses the native editing host (multiple blocks: %s)", multiple => {
    const { root, text } = editorSelection();
    const start = text.firstChild!;
    let end = start;
    if (multiple) {
      const next = text.cloneNode(false) as HTMLElement;
      next.textContent = "Second native paragraph";
      root.append(next); end = next.firstChild!;
    }
    const selection = document.getSelection()!;
    const anchorOffset = multiple ? 6 : 14;
    selection.setBaseAndExtent(end, anchorOffset, start, 3);
    const nativeRestore = selection.setBaseAndExtent.bind(selection);
    vi.spyOn(selection, "setBaseAndExtent").mockImplementation((anchor, anchorIndex, focus, focusIndex) => {
      text.focus({ preventScroll: true });
      nativeRestore(anchor, anchorIndex, focus, focusIndex);
    });
    const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state({ selectionKind: multiple ? "multiple" : "text" })} editorRoot={root} onCommand={onCommand} />);
    const bold = screen.getByRole("button", { name: "Bold" });
    const focusControl = bold.focus.bind(bold);
    // Chrome retains the text range when keyboard focus moves to a toolbar control.
    vi.spyOn(bold, "focus").mockImplementation(options => {
      const { anchorNode, anchorOffset: anchorIndex, focusNode, focusOffset: focusIndex } = selection;
      focusControl(options);
      if (anchorNode && focusNode) nativeRestore(anchorNode, anchorIndex, focusNode, focusIndex);
    });
    bold.focus();
    const dispatches: { active: Element | null; anchorNode: Node | null; anchorOffset: number; focusNode: Node | null; focusOffset: number }[] = [];
    onCommand.mockImplementation(() => {
      dispatches.push({ active: document.activeElement, anchorNode: selection.anchorNode, anchorOffset: selection.anchorOffset,
        focusNode: selection.focusNode, focusOffset: selection.focusOffset });
      text.focus({ preventScroll: true });
      nativeRestore(end, anchorOffset, start, 3);
    });
    fireEvent.click(bold);
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expect(dispatches).toEqual([{ active: bold, anchorNode: end, anchorOffset, focusNode: start, focusOffset: 3 }]);
    expect(document.activeElement).toBe(bold);
    fireEvent.keyDown(bold, { key: "Escape" });
    expect(document.activeElement).toBe(text);
    expect(selection.anchorNode).toBe(end);
    expect(selection.anchorOffset).toBe(anchorOffset);
    expect(selection.focusNode).toBe(start);
    expect(selection.focusOffset).toBe(3);
  });

  it("refuses a selection belonging to a different editor", () => {
    const { root } = editorSelection();
    const other = document.createElement("div"); document.body.append(other); roots.push(other);
    render(<NotesSelectionToolbar state={state()} editorRoot={other} onCommand={vi.fn()} />);
    expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull();
    expect(root.contains(document.getSelection()!.anchorNode)).toBe(true);
  });

  it("shows desktop caret formatting, preserves the insertion point and withholds readonly controls", () => {
    const { root, text } = editorSelection(true); const onCommand = vi.fn();
    const view = render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={onCommand} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    expect(within(toolbar).getByRole("button", { name: "Text style" }).textContent).toBe("Body");
    fireEvent.click(within(toolbar).getByRole("button", { name: "Bold" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expect(document.getSelection()?.isCollapsed).toBe(true);
    expect(document.getSelection()?.anchorNode).toBe(text.firstChild);
    expect(document.getSelection()?.anchorOffset).toBe(0);
    view.rerender(<NotesSelectionToolbar state={state({ readOnly: true })} editorRoot={root} onCommand={vi.fn()} />);
    expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull();
  });

  it("exposes native paragraph list conversion and persisted alignment while preserving a range", () => {
    const { root } = editorSelection(); const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state({ style: { ...state().style, alignment: "center" }, textKind: "number", selectionKind: "list" })} editorRoot={root} onCommand={onCommand} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "List style" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "Number" }));
    fireEvent.click(screen.getByRole("option", { name: "Checklist" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Text alignment" }), { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "Align center" }));
    fireEvent.click(screen.getByRole("option", { name: "Align right" }));
    expect(onCommand.mock.calls).toEqual([["list-check"], ["align-right"]]);
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("enters formatting with Alt+F10 and returns Tab and Escape to the real editable", async () => {
    const { root, text } = editorSelection(true);
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    fireEvent.keyDown(text, { key: "F10", altKey: true });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Text style" })));
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement).toBe(text);
    expect(document.getSelection()?.anchorOffset).toBe(0);
    fireEvent.keyDown(text, { key: "F10", altKey: true });
    fireEvent.keyDown(screen.getByRole("button", { name: "Text style" }), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull());
    expect(document.activeElement).toBe(text);
    fireEvent.keyDown(text, { key: "F10", altKey: true });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Text style" })));
    expect(document.getSelection()?.anchorOffset).toBe(0);
  });

  it("returns to the focused editing host when its nested rich-text root cannot receive focus", async () => {
    const { root, text, range } = editorSelection(true);
    root.setAttribute("contenteditable", "true"); root.focus();
    document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(range);
    const nestedFocus = vi.spyOn(text, "focus").mockImplementation(() => undefined);
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    fireEvent.keyDown(root, { key: "F10", altKey: true });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Text style" })));
    fireEvent(document, new Event("selectionchange"));
    fireEvent.keyDown(screen.getByRole("button", { name: "Text style" }), { key: "Escape" });
    expect(document.activeElement).toBe(root);
    expect(nestedFocus).not.toHaveBeenCalled();
    expect(document.getSelection()?.anchorNode).toBe(text.firstChild);
    expect(document.getSelection()?.anchorOffset).toBe(0);
  });

  it("keeps the chosen formatting control focused after keyboard entry and canvas movement", async () => {
    const fixture = canvasSelection(true);
    measureCanvas(fixture, rect(400, 260, 500, 400), 42);
    selectedRect = rect(600, 400, 0, 20);
    const current = state();
    const view = render(<NotesSelectionToolbar state={current} editorRoot={fixture.root} onCommand={vi.fn()} />);
    fireEvent.keyDown(fixture.text, { key: "F10", altKey: true });
    const first = screen.getByRole("button", { name: "Text style" });
    await waitFor(() => expect(document.activeElement).toBe(first));
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const bold = screen.getByRole("button", { name: "Bold" });
    expect(document.activeElement).toBe(bold);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    const before = toolbar.style.left;
    selectedRect = rect(660, 410, 0, 20);
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={vi.fn()} />);
    await waitFor(() => expect(toolbar.style.left).not.toBe(before));
    expect(document.activeElement).toBe(bold);
    expect(document.getSelection()?.isCollapsed).toBe(true);
  });

  it.each(["canvas host", "another editable"] as const)("hides a residual table caret when %s takes focus for object selection", async focusTarget => {
    const fixture = canvasSelection(true); measureCanvas(fixture); selectedRect = rect(420, 400, 80, 20);
    const onCommand = vi.fn();
    const view = render(<NotesSelectionToolbar state={state({ selectionKind: "table" })} editorRoot={fixture.root} onCommand={onCommand} />);
    expect(screen.getByRole("toolbar", { name: "Selected text formatting" })).toBeTruthy();
    const target = focusTarget === "canvas host" ? fixture.root : document.createElement("p");
    if (target !== fixture.root) { target.setAttribute("contenteditable", "true"); target.tabIndex = 0; target.textContent = "Another editable"; fixture.root.append(target); }
    target.focus();
    // Native object selection can leave an empty DOM caret in the previously edited cell.
    const residual = document.createRange(); residual.setStart(fixture.text.firstChild!, 0); residual.collapse(true);
    document.getSelection()!.removeAllRanges(); document.getSelection()!.addRange(residual);
    view.rerender(<NotesSelectionToolbar state={state({ tool: "select", subTool: null, selectionKind: "shape", contextTool: "shapes" })} editorRoot={fixture.root} onCommand={onCommand} />);
    fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull());
    expect(document.activeElement).toBe(target);
    expect(document.getSelection()?.anchorNode).toBe(fixture.text.firstChild);
    expect(document.getSelection()?.isCollapsed).toBe(true);
    expect(onCommand).not.toHaveBeenCalled();
  });

  it("contains formatting and its menus in one canvas layer and flips below near its top", () => {
    const { root } = editorSelection(); root.setAttribute("data-notes-document", "isolated-note");
    selectedRect = rect(404, 110, 40, 20);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this === root) return rect(400, 100, 320, 400);
      if (this.getAttribute("role") === "toolbar") return rect(0, 0, 278, 40);
      return rect(400, 138, 126, 80);
    });
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    const layer = toolbar.parentElement as HTMLElement;
    expect(layer.hasAttribute("data-notes-selection-layer")).toBe(true);
    expect(Number.parseFloat(layer.style.left)).toBe(400);
    expect(Number.parseFloat(layer.style.top)).toBe(100);
    expect(Number.parseFloat(layer.style.width)).toBe(320);
    expect(Number.parseFloat(layer.style.height)).toBe(400);
    expect(Number.parseFloat(toolbar.style.left)).toBeGreaterThanOrEqual(8);
    expect(Number.parseFloat(toolbar.style.maxWidth)).toBe(304);
    expect(Number.parseFloat(toolbar.style.top)).toBe(38);
    fireEvent.click(screen.getByRole("button", { name: "Text style" }));
    const popup = screen.getByRole("listbox").parentElement as HTMLElement;
    expect(popup.parentElement).toBe(layer);
    expect(popup.style.position).toBe("absolute");
    expect(Number.parseFloat(popup.style.left)).toBeGreaterThanOrEqual(8);
    expect(Number.parseFloat(popup.style.maxWidth)).toBe(304);
  });

  it("follows camera-only state updates below Notes chrome without changing native focus or backward selection", async () => {
    const fixture = canvasSelection(); measureCanvas(fixture);
    const selection = document.getSelection()!;
    selection.setBaseAndExtent(fixture.text.firstChild!, fixture.text.textContent!.length, fixture.text.firstChild!, 0);
    selectedRect = rect(420, 500, 80, 20);
    const onCommand = vi.fn(); const current = state();
    const view = render(<NotesSelectionToolbar state={current} editorRoot={fixture.root} onCommand={onCommand} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    await waitFor(() => expect(Number.parseFloat(toolbar.style.top)).toBe(192));
    const layer = toolbar.parentElement as HTMLElement;
    expect(layer.parentElement).toBe(fixture.shell);
    expect(Number.parseFloat(layer.style.top)).toBe(0);
    expect(Number.parseFloat(layer.style.height)).toBe(400);
    selectedRect = rect(420, 465, 80, 20);
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={onCommand} />);
    await waitFor(() => expect(Number.parseFloat(toolbar.style.top)).toBe(157));
    expect(document.activeElement).toBe(fixture.text);
    expect(selection.anchorNode).toBe(fixture.text.firstChild);
    expect(selection.anchorOffset).toBe(fixture.text.textContent!.length);
    expect(selection.focusOffset).toBe(0);
    expect(onCommand).not.toHaveBeenCalled();
  });

  it("moves an open formatting dropdown with the camera inside the same clipped canvas layer", async () => {
    const fixture = canvasSelection(); measureCanvas(fixture); preserveChromeControlFocus(fixture.root); selectedRect = rect(420, 500, 80, 20);
    const onCommand = vi.fn(); const current = state();
    const view = render(<NotesSelectionToolbar state={current} editorRoot={fixture.root} onCommand={onCommand} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    await waitFor(() => expect(Number.parseFloat(toolbar.style.top)).toBe(192));
    fireEvent.keyDown(screen.getByRole("button", { name: "Text style" }), { key: "ArrowDown" });
    const popup = screen.getByRole("listbox").parentElement as HTMLElement;
    const layer = toolbar.parentElement;
    expect(popup.parentElement).toBe(layer);
    expect(popup.style.position).toBe("absolute");
    const before = Number.parseFloat(popup.style.top);
    selectedRect = rect(420, 465, 80, 20);
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={onCommand} />);
    await waitFor(() => expect(Number.parseFloat(popup.style.top)).toBe(before - 35));
    expect(popup.parentElement).toBe(layer);
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "Body" }));
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("reveals keyboard-focused list options by scrolling only their clipped popup", () => {
    const fixture = canvasSelection(); measureCanvas(fixture); preserveChromeControlFocus(fixture.root); selectedRect = rect(420, 400, 80, 20);
    render(<NotesSelectionToolbar state={state()} editorRoot={fixture.root} onCommand={vi.fn()} />);
    fireEvent.keyDown(screen.getByRole("button", { name: "List style" }), { key: "ArrowDown" });
    const list = screen.getByRole("listbox", { name: "List style" });
    const popup = list.parentElement as HTMLElement;
    Object.defineProperty(popup, "clientHeight", { configurable: true, value: 60 });
    Object.defineProperty(popup, "scrollHeight", { configurable: true, value: 132 });
    Object.defineProperty(popup, "getBoundingClientRect", { configurable: true, value: () => rect(408, 500, 126, 60) });
    const options = within(list).getAllByRole("option");
    options.forEach((option, index) => Object.defineProperty(option, "getBoundingClientRect", { configurable: true, value: () => rect(408, 500 + index * 44 - popup.scrollTop, 126, 44) }));
    const outsideScroll = [fixture.root.scrollTop, fixture.shell.scrollTop, fixture.section.scrollTop, window.scrollY];
    fireEvent.keyDown(options[0], { key: "End" });
    const last = screen.getByRole("option", { name: "Checklist" });
    expect(document.activeElement).toBe(last);
    expect(popup.scrollTop).toBe(72);
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(popup.getBoundingClientRect().bottom);
    fireEvent.keyDown(last, { key: "Home" });
    expect(document.activeElement).toBe(options[0]);
    expect(popup.scrollTop).toBe(0);
    expect(options[0].getBoundingClientRect().top).toBeGreaterThanOrEqual(popup.getBoundingClientRect().top);
    expect([fixture.root.scrollTop, fixture.shell.scrollTop, fixture.section.scrollTop, window.scrollY]).toEqual(outsideScroll);
  });

  it.each([
    ["above the canvas", rect(420, 220, 80, 20)],
    ["left of the canvas", rect(300, 400, 80, 20)],
    ["right of the canvas", rect(730, 400, 80, 20)],
    ["below the canvas", rect(420, 670, 80, 20)],
  ] as const)("hides formatting when camera movement takes its text %s and restores it on return", async (_label, hiddenRect) => {
    const fixture = canvasSelection(); measureCanvas(fixture); selectedRect = rect(420, 400, 80, 20);
    const onCommand = vi.fn(); const current = state();
    const view = render(<NotesSelectionToolbar state={current} editorRoot={fixture.root} onCommand={onCommand} />);
    expect(screen.getByRole("toolbar", { name: "Selected text formatting" })).toBeTruthy();
    selectedRect = hiddenRect;
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={onCommand} />);
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull());
    expect(document.activeElement).toBe(fixture.text);
    expect(document.getSelection()?.toString()).toBe("Selected native text");
    selectedRect = rect(420, 400, 80, 20);
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={onCommand} />);
    await waitFor(() => expect(screen.getByRole("toolbar", { name: "Selected text formatting" })).toBeTruthy());
  });

  it("clips the touch accessory to the visual viewport while docking above its visible canvas bottom", async () => {
    coarse = true;
    vi.stubGlobal("visualViewport", { offsetLeft: 0, offsetTop: 0, width: 800, height: 550, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const fixture = canvasSelection(true); measureCanvas(fixture, rect(400, 260, 320, 400), 94); selectedRect = rect(420, 400, 80, 20);
    render(<NotesSelectionToolbar state={state()} editorRoot={fixture.root} onCommand={vi.fn()} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    await waitFor(() => expect(Number.parseFloat(toolbar.style.top)).toBe(230));
    expect(toolbar.getAttribute("data-notes-selection-layout")).toBe("marks");
    const layer = toolbar.parentElement as HTMLElement;
    expect(layer.style.clipPath).toBe("inset(0px 0px 110px 0px)");
    expect(Number.parseFloat(toolbar.style.maxWidth)).toBe(304);
    expect(document.activeElement).toBe(fixture.text);
    expect(document.getSelection()?.isCollapsed).toBe(true);
  });

  it("fits complete touch formatting controls and menus into an 86.5px canvas without losing backward selection", async () => {
    coarse = true;
    vi.stubGlobal("visualViewport", { offsetLeft: 0, offsetTop: 0, width: 390, height: 480, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const canvas = rect(56, 365.5, 279, 86.5);
    const fixture = canvasSelection(); measureCanvas(fixture, canvas, 96); preserveChromeControlFocus(fixture.root);
    const selection = document.getSelection()!; const node = fixture.text.firstChild!;
    selection.setBaseAndExtent(node, fixture.text.textContent!.length, node, 0);
    selectedRect = rect(88, 380, 120, 20);
    let dispatchRange: { anchor: Node | null; anchorOffset: number; focus: Node | null; focusOffset: number } | undefined;
    const onCommand = vi.fn(() => { dispatchRange = { anchor: selection.anchorNode, anchorOffset: selection.anchorOffset, focus: selection.focusNode, focusOffset: selection.focusOffset }; });
    render(<NotesSelectionToolbar state={state()} editorRoot={fixture.root} onCommand={onCommand} />);
    const bar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    await waitFor(() => expect(Number.parseFloat(bar.style.top)).toBe(26.5));
    expect(bar.getAttribute("data-notes-selection-layout")).toBe("marks");
    expect(bar.getBoundingClientRect().height).toBe(52);
    for (const button of within(bar).getAllByRole("button")) {
      const bounds = button.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThanOrEqual(44); expect(bounds.height).toBe(44);
      expect(bounds.left).toBeGreaterThanOrEqual(canvas.left); expect(bounds.right).toBeLessThanOrEqual(canvas.right);
      expect(bounds.top).toBeGreaterThanOrEqual(canvas.top); expect(bounds.bottom).toBeLessThanOrEqual(canvas.bottom);
    }
    const outsideScroll = [fixture.root.scrollTop, fixture.shell.scrollTop, fixture.section.scrollTop, window.scrollY];
    for (const label of ["Text style", "Text emphasis", "List style", "Text alignment"]) {
      fireEvent.keyDown(within(bar).getByRole("button", { name: label }), { key: "ArrowDown" });
      const menu = screen.getByRole(label === "Text emphasis" ? "menu" : "listbox", { name: label });
      const popup = menu.parentElement as HTMLElement;
      expect(popup.parentElement).toBe(bar.parentElement);
      expect(Number.parseFloat(popup.style.maxHeight)).toBe(70.5);
      expect(Number.parseFloat(popup.style.top)).toBeGreaterThanOrEqual(8);
      expect(Number.parseFloat(popup.style.top) + Number.parseFloat(popup.style.maxHeight)).toBeLessThanOrEqual(canvas.height - 8);
      if (label === "Text emphasis") {
        expect(within(menu).getAllByRole("menuitemcheckbox").map(button => button.textContent)).toEqual(["Bold", "Italic", "Underline", "Strikethrough"]);
        fireEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Bold" }));
      } else fireEvent.keyDown(document, { key: "Escape" });
    }
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expect(dispatchRange).toEqual({ anchor: node, anchorOffset: fixture.text.textContent!.length, focus: node, focusOffset: 0 });
    expect(selection.anchorNode).toBe(node); expect(selection.anchorOffset).toBe(fixture.text.textContent!.length); expect(selection.focusOffset).toBe(0);
    expect([fixture.root.scrollTop, fixture.shell.scrollTop, fixture.section.scrollTop, window.scrollY]).toEqual(outsideScroll);
    fireEvent.keyDown(within(bar).getByRole("button", { name: "Text alignment" }), { key: "Escape" });
    expect(document.activeElement).toBe(fixture.text);
    expect(selection.anchorOffset).toBe(fixture.text.textContent!.length); expect(selection.focusOffset).toBe(0);
  });

  it("keeps every formatting action reachable in one row on a narrow short touch canvas", async () => {
    coarse = true;
    const fixture = canvasSelection(); const canvas = rect(56, 365.5, 209, 86.5);
    measureCanvas(fixture, canvas, 96); preserveChromeControlFocus(fixture.root); selectedRect = rect(88, 380, 80, 20);
    const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state()} editorRoot={fixture.root} onCommand={onCommand} />);
    const bar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    await waitFor(() => expect(bar.getAttribute("data-notes-selection-layout")).toBe("combined"));
    expect(within(bar).getAllByRole("button").map(button => button.getAttribute("aria-label"))).toEqual(["Text style", "More formatting"]);
    const bounds = bar.getBoundingClientRect();
    expect(bounds.height).toBe(52); expect(bounds.left).toBeGreaterThanOrEqual(canvas.left); expect(bounds.right).toBeLessThanOrEqual(canvas.right);
    expect(bounds.top).toBeGreaterThanOrEqual(canvas.top); expect(bounds.bottom).toBeLessThanOrEqual(canvas.bottom);
    fireEvent.keyDown(within(bar).getByRole("button", { name: "More formatting" }), { key: "ArrowDown" });
    const menu = screen.getByRole("menu", { name: "More formatting" });
    expect(within(menu).getAllByRole("menuitemcheckbox").map(button => button.textContent)).toEqual(["Bold", "Italic", "Underline", "Strikethrough", "Bullet", "Number", "Checklist", "Align left", "Align center", "Align right"]);
    fireEvent.click(within(menu).getByRole("menuitemcheckbox", { name: "Align right" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("align-right");
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("withholds formatting for a range outside the visible Notes area", () => {
    const { root } = editorSelection(); root.setAttribute("data-notes-document", "isolated-note");
    vi.spyOn(root, "getBoundingClientRect").mockReturnValue(rect(400, 100, 320, 400));
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull();
  });

  it("retains selection while keyboard navigation focuses the Heading menu", async () => {
    const { root } = editorSelection(); const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state({ textKind: "title" })} editorRoot={root} onCommand={onCommand} />);
    const trigger = screen.getByRole("button", { name: "Text style" }); trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("option", { name: "Heading" }));
    document.getSelection()?.removeAllRanges(); fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(screen.getByRole("toolbar", { name: "Selected text formatting" })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: "Body" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("insert-body");
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("places coarse-pointer caret formatting above the native keyboard viewport", () => {
    coarse = true;
    vi.stubGlobal("visualViewport", { offsetLeft: 0, offsetTop: 20, width: 320, height: 340, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const { root } = editorSelection(true);
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    const toolbar = screen.getByRole("toolbar", { name: "Selected text formatting" });
    expect(Number.parseFloat((toolbar.parentElement as HTMLElement).style.top) + Number.parseFloat(toolbar.style.top)).toBe(300);
    expect(Number.parseFloat(toolbar.style.left)).toBeGreaterThanOrEqual(8);
    expect(Number.parseFloat(toolbar.style.left)).toBeLessThanOrEqual(92);
  });

  it("hides the selection toolbar on Escape while keeping its native selection", async () => {
    const { root, text } = editorSelection();
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={vi.fn()} />);
    const bold = screen.getByRole("button", { name: "Bold" }); bold.focus();
    fireEvent.keyDown(bold, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull());
    expect(document.activeElement).toBe(text);
    expect(document.getSelection()?.toString()).toBe("Selected native text");
  });

  it("preserves formatting focus and the caret when a narrow canvas groups emphasis controls", async () => {
    const fixture = canvasSelection(true);
    measureCanvas(fixture, rect(400, 260, 500, 400), 42);
    selectedRect = rect(420, 400, 0, 20);
    const onCommand = vi.fn(), current = state();
    const view = render(<NotesSelectionToolbar state={current} editorRoot={fixture.root} onCommand={onCommand} />);
    screen.getByRole("button", { name: "Bold" }).focus();
    measureCanvas(fixture, rect(400, 260, 260, 400), 42);
    view.rerender(<NotesSelectionToolbar state={{ ...current }} editorRoot={fixture.root} onCommand={onCommand} />);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Text emphasis" })));
    expect(document.getSelection()?.isCollapsed).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("menuitemcheckbox", { name: "Bold" }));
    expect(onCommand).toHaveBeenCalledExactlyOnceWith("bold");
    expect(document.getSelection()?.isCollapsed).toBe(true);
  });

  it("withholds stale selection commands when the edited content is removed", async () => {
    const { root, text } = editorSelection(); const onCommand = vi.fn();
    render(<NotesSelectionToolbar state={state()} editorRoot={root} onCommand={onCommand} />);
    const bold = screen.getByRole("button", { name: "Bold" });
    bold.focus();
    text.remove();
    fireEvent.click(bold);
    expect(onCommand).not.toHaveBeenCalled();
    fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Selected text formatting" })).toBeNull());
  });
});
