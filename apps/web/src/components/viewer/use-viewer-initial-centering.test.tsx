// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useRef } from "react";
import { useViewerInitialCentering } from "./use-viewer-initial-centering";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("stops the opening fit before a text-selection toolbar can move the page under a drag", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const done = { current: false }, moved = { current: false };
  const transform = { current: { tx: 0, ty: 0, scale: 1 } };
  const apply = vi.fn((next: {tx:number;ty:number;scale:number}) => { transform.current = next; });
  function Harness() {
    const viewport = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null);
    useViewerInitialCentering({ initialFitDoneRef: done, viewportRef: viewport, zoomLayerRef: layer, userMovedRef: moved, layerNaturalRef: useRef({w:0,h:0}), viewportSizeRef: useRef({w:0,h:0}), transformRef: transform, setTransform: vi.fn(), applyLiveTransform: apply });
    return <div data-testid="walkthrough-viewer"><div data-testid="viewer-tool-subrow-slot" /><div ref={el=>{viewport.current=el;if(el){Object.defineProperties(el,{clientWidth:{value:1000},clientHeight:{value:700}});el.getBoundingClientRect=()=>DOMRect.fromRect({width:1000,height:700});}}}><div ref={el=>{layer.current=el;if(el)Object.defineProperties(el,{offsetWidth:{value:816},offsetHeight:{value:1056}});}}><div data-page-key="floor:0" ref={el=>{if(el)el.getBoundingClientRect=()=>DOMRect.fromRect({width:816,height:1056});}} /></div></div></div>;
  }
  const view = render(<Harness />);
  expect(apply).toHaveBeenCalledTimes(1);
  done.current = true;
  apply.mockClear();
  const before = { ...transform.current };
  await act(async () => { view.getByTestId("viewer-tool-subrow-slot").append(document.createElement("div")); });
  expect(apply).not.toHaveBeenCalled();
  expect(transform.current).toEqual(before);
  expect(moved.current).toBe(false);
});
it("applies the first measured fit to the live layer before the browser paints", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  const moved={current:false};
  const transform = { current: { tx: 0, ty: 0, scale: 1 } }, apply = vi.fn((next: {tx:number;ty:number;scale:number})=>{transform.current=next;moved.current=true;}), setTransform = vi.fn();
  function Harness() {
    const viewport = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null);
    useViewerInitialCentering({viewportRef:viewport,zoomLayerRef:layer,userMovedRef:moved,layerNaturalRef:useRef({w:0,h:0}),viewportSizeRef:useRef({w:0,h:0}),transformRef:transform,setTransform,applyLiveTransform:apply});
    return <div ref={el=>{viewport.current=el;if(el){Object.defineProperties(el,{clientWidth:{value:1000},clientHeight:{value:700}});el.getBoundingClientRect=()=>DOMRect.fromRect({width:1000,height:700});}}}><div ref={el=>{layer.current=el;if(el)Object.defineProperties(el,{offsetWidth:{value:816},offsetHeight:{value:1056}});}}><div data-page-key="floor:0" ref={el=>{if(el)el.getBoundingClientRect=()=>DOMRect.fromRect({width:816,height:1056});}}/></div></div>;
  }
  render(<Harness/>);
  expect(apply).toHaveBeenCalledTimes(1);
  const next=apply.mock.calls[0]![0];
  expect(next.tx+816*next.scale/2).toBeCloseTo(500);
  expect(next.scale).toBeCloseTo(0.6371359223);
  expect(setTransform).toHaveBeenCalledWith(next);
  expect(moved.current).toBe(false);
});
it.each([{held:false,active:true},{held:true,active:true},{held:false,active:false}])("keeps the camera owner when a row opens: %j", async ({held,active}) => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  let top = 48;
  const transform = { current: { tx: 20, ty: 100, scale: 2 } },
    apply = vi.fn(),
    setTransform = vi.fn();
  function Harness() {
    const viewportRef = useRef<HTMLDivElement>(null),
      zoomLayerRef = useRef<HTMLDivElement>(null),
      moved = useRef(true),
      size = useRef({ w: 800, h: 600 }),
      layerSize = useRef({ w: 1000, h: 2000 });
    useViewerInitialCentering({
      isActive:active,
      cameraHeldRef:{current:held},
      viewportRef,
      zoomLayerRef,
      userMovedRef: moved,
      layerNaturalRef: layerSize,
      viewportSizeRef: size,
      transformRef: transform,
      setTransform,
      applyLiveTransform: apply,
    });
    return (
      <div data-testid="walkthrough-viewer">
        <div data-testid="viewer-tool-subrow-slot" />
        <div
          ref={(el) => {
            viewportRef.current = el;
            if (el) el.getBoundingClientRect = () => ({ top }) as DOMRect;
          }}
        >
          <div ref={zoomLayerRef} />
        </div>
      </div>
    );
  }
  const { getByTestId } = render(<Harness />);
  top = 90;
  await act(async () => {
    getByTestId("viewer-tool-subrow-slot").append(
      document.createElement("div"),
    );
  });
  if(held||!active){expect(apply).not.toHaveBeenCalled();expect(setTransform).not.toHaveBeenCalled();return;}
  expect(apply).toHaveBeenLastCalledWith({ tx: 20, ty: 58, scale: 2 });
  expect(setTransform).toHaveBeenLastCalledWith({ tx: 20, ty: 58, scale: 2 });
});
