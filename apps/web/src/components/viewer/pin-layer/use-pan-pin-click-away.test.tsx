// @vitest-environment jsdom
import {useRef} from "react";
import {cleanup,fireEvent,render} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {usePanPinClickAway} from "./use-pan-pin-click-away";
afterEach(cleanup);
function Surface({dismiss}:{dismiss:()=>void}) {
  const ref=useRef<HTMLDivElement>(null);
  usePanPinClickAway(ref,true,dismiss);
  return <div data-testid="viewer-viewport"><div data-page-key="floor:0"><div data-testid="blank"/><div className="pdfjsTextLayer"><span>Text</span></div><button data-pin-id="pin">Pin</button><div ref={ref}/></div></div>;
}
function pointer(target:Element|Window,type:string,x:number) {
  const event=new Event(type,{bubbles:true});
  Object.assign(event,{button:0,pointerId:1,clientX:x,clientY:10});
  fireEvent(target,event);
}
it("dismisses a blank-page click when Pan captures pointerup at the viewport",()=>{
  const dismiss=vi.fn();const view=render(<Surface dismiss={dismiss}/>);
  pointer(view.getByTestId("blank"),"pointerdown",10);
  pointer(view.getByTestId("viewer-viewport"),"pointerup",11);
  expect(dismiss).toHaveBeenCalledTimes(1);
});
it("keeps popups through pan and native text drags and pin clicks",()=>{
  const dismiss=vi.fn();const view=render(<Surface dismiss={dismiss}/>);
  pointer(view.getByTestId("blank"),"pointerdown",10);
  pointer(window,"pointermove",50);pointer(window,"pointerup",10);
  pointer(view.getByText("Text"),"pointerdown",10);pointer(window,"pointerup",10);
  pointer(view.getByText("Pin"),"pointerdown",10);pointer(window,"pointerup",10);
  expect(dismiss).not.toHaveBeenCalled();
});
