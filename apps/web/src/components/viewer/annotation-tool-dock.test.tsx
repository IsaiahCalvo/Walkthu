// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {ToolbarSettingsContext} from "./survey/toolbar-settings";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";

describe("AnnotationToolDock", () => {
  afterEach(cleanup);
  beforeEach(() => {
    const store = getStrokeStyleStore();
    store.setPenStyle({ color: "#000000", opacity: 1, widthPx: 2 });
    store.setHighlighterStyle({ color: "#fde047", opacity: 0.4, widthPx: 12 });
    store.setEraserSettings({ mode: "partial", radiusPx: 12 });
  });

  it("uses Survey quick colors and its typed width card in the formatting row", () => {
    const store=getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="pen" placement="command-bar"/>);
    fireEvent.click(screen.getByRole("button",{name:"Red"}));
    expect(store.getState().pen.color.toLowerCase()).toBe("#ff0000");
    fireEvent.click(screen.getByRole("button",{name:"Width: 1.5 pt"}));
    expect(screen.getByRole("slider",{name:"Width slider"})).toBeTruthy();
    const width=screen.getByRole("textbox",{name:"Width"});
    width.focus();
    fireEvent.change(width,{target:{value:"7.5"}});fireEvent.keyDown(width,{key:"Enter"});
    expect(store.getState().pen.widthPx).toBe(10);
  });

  it("keeps text settings inline and lets Aa show and hide the text controls", () => {
    render(<AnnotationToolDock activeTool="text" placement="command-bar"/>);
    const toggle=screen.getByRole("button",{name:"Edit text"});
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button",{name:"Font"})).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.queryByRole("button",{name:"Font"})).toBeNull();
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button",{name:"Font"})).toBeTruthy();
  });

  it("moves the same width control into Survey More and keeps it functional",()=>{
    render(<ToolbarSettingsContext.Provider value={{plan:{compact:[],overflow:["width"]},registerOverflow:()=>{}}}><AnnotationToolDock activeTool="pen" placement="command-bar"/></ToolbarSettingsContext.Provider>);
    expect(screen.queryByRole("button",{name:"Width: 1.5 pt"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"More settings"}));
    fireEvent.click(screen.getByRole("button",{name:"Width: 1.5 pt"}));
    fireEvent.click(screen.getByRole("option",{name:"6 pt"}));
    expect(getStrokeStyleStore().getState().pen.widthPx).toBe(8);
  });

  it("changes pen color, width, and opacity", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="pen" />);

    fireEvent.click(screen.getByRole("button", { name: "Color" }));
    fireEvent.click(screen.getByRole("button", { name: "#FF0000" }));
    expect(store.getState().pen.color).toBe("#FF0000");

    fireEvent.click(screen.getByRole("button", { name: "Width: 1.5 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "6 pt" }));
    expect(store.getState().pen.widthPx).toBe(8);

    fireEvent.click(screen.getByRole("button", { name: "Color" }));
    fireEvent.keyDown(screen.getByRole("slider", { name: "Opacity" }), { key: "ArrowLeft" });
    expect(store.getState().pen.opacity).toBeLessThan(1);

    fireEvent.change(
      screen.getByRole("textbox", { name: "Opacity percentage" }),
      { target: { value: "65" } },
    );
    expect(store.getState().pen.opacity).toBe(0.65);
  });

  it("changes eraser mode and size", () => {
    const store = getStrokeStyleStore();
    render(<AnnotationToolDock activeTool="eraser" />);

    fireEvent.click(screen.getByRole("button", { name: "Whole erase" }));
    expect(store.getState().eraser.mode).toBe("entire");
    fireEvent.click(screen.getByRole("button", { name: "Eraser size: 18 pt" }));
    fireEvent.click(screen.getByRole("option", { name: "24 pt" }));
    expect(store.getState().eraser.radiusPx).toBe(16);
  });

  it("uses pen settings for shapes", () => {
    render(<AnnotationToolDock activeTool="shape-arrow" />);
    expect(screen.getByRole("button", { name: "Color" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Style" })).toBeTruthy();
  });
});
