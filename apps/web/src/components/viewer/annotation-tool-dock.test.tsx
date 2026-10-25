// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {ToolbarSettingsContext} from "./survey/toolbar-settings";
import { AnnotationToolDock } from "./annotation-tool-dock";
import { getStrokeStyleStore } from "./stroke-layer/stroke-style-store";

afterEach(cleanup);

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

it('stores typed plain Text border width, colors and dash style as renderable saved metadata',async()=>{
 const {TextAnnotationView}=await import('./stroke-layer/text-annotation-view');
 const {normalizeAnnotationStroke}=await import('@/lib/annotation-mutation');
 const store=getStrokeStyleStore();store.setTextStyle({color:'#000000',opacity:1,widthPx:16,lineStyle:'solid',textFormat:{}});
 const dock=render(<AnnotationToolDock activeTool="text" placement="command-bar"/>);
 fireEvent.click(screen.getByRole('button',{name:'Width: 1.5 pt'}));const width=screen.getByRole('textbox',{name:'Width'});fireEvent.change(width,{target:{value:'3'}});fireEvent.keyDown(width,{key:'Enter'});fireEvent.keyDown(document.body,{key:'Escape'});
 fireEvent.click(screen.getByRole('button',{name:'Border and fill color'}));fireEvent.click(screen.getByRole('button',{name:'#0000FF'}));
 const borderOpacity=screen.getByRole('textbox',{name:'Opacity percentage'});fireEvent.change(borderOpacity,{target:{value:'30'}});fireEvent.blur(borderOpacity);
 fireEvent.click(screen.getByRole('tab',{name:'Fill'}));fireEvent.click(screen.getByRole('button',{name:'#FF0000'}));
 const fillOpacity=screen.getByRole('textbox',{name:'Opacity percentage'});fireEvent.change(fillOpacity,{target:{value:'40'}});fireEvent.blur(fillOpacity);fireEvent.keyDown(document.body,{key:'Escape'});
 fireEvent.click(screen.getByRole('button',{name:'Style'}));fireEvent.click(screen.getByText('Dashed'));
 const style=store.getState().text,points=[{xPct:.1,yPct:.1},{xPct:.6,yPct:.1},{xPct:.6,yPct:.4},{xPct:.1,yPct:.4},{xPct:.1,yPct:.1}];
 const normalized=normalizeAnnotationStroke({points,geometry:{type:'centerline',segments:[points]},color:style.color,opacity:style.opacity,widthPx:style.widthPx,lineStyle:style.lineStyle,text:{kind:'text',value:'Saved note',fontSizePx:style.widthPx,format:style.textFormat}});
 expect(normalized.ok).toBe(true);if(!normalized.ok)throw new Error('Invalid text metadata');
 expect(normalized.value.text?.format).toMatchObject({borderWidth:4,borderColor:'#0000FF',borderOpacity:.3,fillColor:'#FF0000',fillOpacity:.4});
 dock.unmount();const saved=JSON.parse(JSON.stringify(normalized.value));const view=render(<svg><TextAnnotationView stroke={saved} width={800} height={600}/></svg>);const rect=view.container.querySelector('rect')!;
 expect(rect.getAttribute('stroke')).toBe('#0000FF');expect(rect.getAttribute('fill')).toBe('#FF0000');expect(rect.getAttribute('stroke-width')).toBe('4');expect(rect.getAttribute('stroke-dasharray')).toBe('6 4');
});


it('activates an explicit plain Text border when the user changes its style',()=>{
 const store=getStrokeStyleStore();store.setTextStyle({color:'#000000',opacity:1,widthPx:16,lineStyle:'solid',textFormat:{}});
 render(<AnnotationToolDock activeTool="text" placement="command-bar"/>);
 fireEvent.click(screen.getByRole('button',{name:'Style'}));fireEvent.click(screen.getByText('Dashed'));
 expect(store.getState().text).toMatchObject({lineStyle:'dashed',textFormat:{borderWidth:2}});
 fireEvent.click(screen.getByRole('button',{name:'Style'}));fireEvent.click(screen.getByText('Solid'));
 expect(store.getState().text).toMatchObject({lineStyle:'solid',textFormat:{borderWidth:2}});
});

it('collects text box settings and Aa into one source More menu',()=>{
 render(<ToolbarSettingsContext.Provider value={{plan:{compact:[],overflow:['width','style','aa']},registerOverflow:()=>{}}}><AnnotationToolDock activeTool="text" placement="command-bar"/></ToolbarSettingsContext.Provider>);
 expect(screen.getAllByRole('button',{name:'More settings'})).toHaveLength(1);
 fireEvent.click(screen.getByRole('button',{name:'More settings'}));
 expect(screen.getByRole('button',{name:'Edit text'})).toBeTruthy();
 expect(screen.getByRole('button',{name:'Style'})).toBeTruthy();
});

it('keeps the inline text styles individual under the parent source plan',()=>{
 const oldWidth=window.innerWidth;Object.defineProperty(window,'innerWidth',{configurable:true,value:504});
 try{render(<ToolbarSettingsContext.Provider value={{plan:{compact:[],overflow:['width','style','aa'],textRowStep:'full'},registerOverflow:()=>{}}}><AnnotationToolDock activeTool="text" placement="command-bar"/></ToolbarSettingsContext.Provider>);
 expect(screen.getByRole('button',{name:'Bold'})).toBeTruthy();expect(screen.getByRole('button',{name:'Italic'})).toBeTruthy();expect(screen.getByRole('button',{name:'Underline'})).toBeTruthy();expect(screen.getByRole('button',{name:'Strikethrough'})).toBeTruthy();
 }finally{Object.defineProperty(window,'innerWidth',{configurable:true,value:oldWidth});}
});
