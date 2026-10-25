// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addWalkthroughEventListener,
  dispatchWalkthroughEvent,
} from "@/lib/walkthrough-events";
import { ViewerActiveStateProvider } from "./viewer-active-state";
import { ViewerModeProvider } from "./viewer-mode";
import { ViewerToolbar } from "./viewer-toolbar";

import {textMarkupStore} from './text-markup/text-markup-store';
afterEach(cleanup);

describe("viewer saved-stroke style controls", () => {
  it("dispatches a bounded restyle request only from the active exact viewer", () => {
    const listener = vi.fn();
    const remove = addWalkthroughEventListener(
      "walkthrough.stroke.style.requested",
      ({ detail }) => listener(detail),
    );
    render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: { kind: "pen", color: "#000000", widthPx: 2 },
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Custom color" }));
    fireEvent.click(screen.getByRole("button", { name: "#FF0000" }));
    expect(listener).toHaveBeenCalledWith({
      walkthroughId: "walk-a",
      patch: { color: "#FF0000", opacity: 1 },
    });
    remove();
  });

  it("forwards color drags as previews followed by one committed change",()=>{
    const listener=vi.fn(),remove=addWalkthroughEventListener("walkthrough.stroke.style.requested",({detail})=>listener(detail));
    try {
      render(<ViewerActiveStateProvider value={{walkthroughId:"walk-a",isActive:true}}><ViewerToolbar activeTool="select" onToolChange={()=>{}}/></ViewerActiveStateProvider>);
      act(()=>dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed",{walkthroughId:"walk-a",selection:{kind:"pen",color:"#000000",widthPx:2,opacity:1}}));
      fireEvent.click(screen.getByRole("button",{name:"Custom color"}));
      const slider=screen.getByRole("slider",{name:"Opacity"});
      vi.spyOn(slider,"getBoundingClientRect").mockReturnValue({left:0,right:100,top:0,bottom:16,width:100,height:16,x:0,y:0,toJSON:()=>({})});
      fireEvent(slider,new MouseEvent("pointerdown",{clientX:25,clientY:8,bubbles:true}));
      expect(listener.mock.calls.every(([detail])=>detail.preview===true)).toBe(true);
      expect(listener).toHaveBeenCalled();
      fireEvent(slider,new MouseEvent("pointerup",{clientX:25,clientY:8,bubbles:true}));
      expect(listener.mock.calls.filter(([detail])=>!detail.preview)).toHaveLength(1);
      expect(listener.mock.calls.at(-1)?.[0].patch.opacity).toBeLessThan(1);
    } finally {remove();}
  });

  it("shows no controls without selection and uses selected highlighter state", () => {
    const { rerender } = render(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(screen.queryByText("Select a stroke")).toBeNull();
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Ink color #ef4444" }),
    ).toBeNull();

    act(() => {
      dispatchWalkthroughEvent("walkthrough.stroke.selectionStyle.changed", {
        walkthroughId: "walk-a",
        selection: { kind: "highlighter", color: "#22d3ee", widthPx: 20 },
      });
    });
    expect(screen.getByTestId("stroke-style-panel")).not.toBeNull();
    expect(
      screen.getByRole("button", { name: "Custom color" }),
    ).not.toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Width: 15 pt" })
        .getAttribute("aria-haspopup"),
    ).toBe("listbox");

    rerender(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="pan" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(screen.getByTestId("stroke-style-panel")).not.toBeNull();

    rerender(
      <ViewerActiveStateProvider
        value={{ walkthroughId: "walk-a", isActive: true }}
      >
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerActiveStateProvider>,
    );
    expect(screen.getByTestId("stroke-style-panel")).not.toBeNull();
    expect(
      screen
        .getByRole("button", { name: "Custom color" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("moves eraser controls out of the side toolbar and hides mutation styles in readonly", () => {
    const { rerender } = render(
      <ViewerToolbar activeTool="eraser" onToolChange={() => {}} />,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();

    rerender(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="select" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });

  it("moves shape controls out of the side toolbar", () => {
    render(<ViewerToolbar activeTool="shape-arrow" onToolChange={() => {}} />);
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });

  it("never exposes shape mutation styles in readonly mode", () => {
    render(
      <ViewerModeProvider value={{ mode: "readonly" }}>
        <ViewerToolbar activeTool="shape-rect" onToolChange={() => {}} />
      </ViewerModeProvider>,
    );
    expect(screen.queryByTestId("stroke-style-panel")).toBeNull();
  });
});

it('shows source mixed border/fill and Width: Mixed in the top Formatting row',()=>{
 render(<ViewerActiveStateProvider value={{walkthroughId:'mixed-viewer',isActive:true}}><ViewerToolbar activeTool='select' onToolChange={()=>{}}/></ViewerActiveStateProvider>);
 act(()=>dispatchWalkthroughEvent('walkthrough.stroke.selectionStyle.changed',{walkthroughId:'mixed-viewer',selection:{kind:'pen',tool:'shape-rect',color:'#ff0000',widthPx:2,opacity:1,toolbarGroup:'selection',paintSwatch:true,mixed:{color:true,width:true,fillColor:true}}}));
 expect(screen.getByRole('button',{name:'Border and fill color (mixed)'})).toBeTruthy();expect(screen.getByRole('button',{name:'Width: Mixed'})).toBeTruthy();expect(screen.queryByRole('button',{name:'Red'})).toBeNull();expect(screen.getByRole('button',{name:'Rectangle Select'})).toBeTruthy();
});

it('places native text actions below the fixed Color and Blend formatting row',()=>{
 const id='text-rows';textMarkupStore.set(id,{selection:{text:'Selected',anchor:{left:0,top:0,width:50,height:20},pages:[{floorId:'f',pageIndex:0,pageNumber:1,text:'Selected',quads:[]} ]}});
 const {container}=render(<ViewerActiveStateProvider value={{walkthroughId:id,isActive:true}}><ViewerToolbar activeTool="text-select" onToolChange={()=>{}}/></ViewerActiveStateProvider>);
 const format=container.querySelector('[data-chrome-format-row]')!,bar=screen.getByRole('toolbar',{name:'Text markup toolbar'});
 expect(format.contains(screen.getByRole('button',{name:'Blend'}))).toBe(true);
 expect(format.contains(bar)).toBe(false);
 expect(container.querySelector('[data-text-selection-row]')?.contains(bar)).toBe(true);
});
