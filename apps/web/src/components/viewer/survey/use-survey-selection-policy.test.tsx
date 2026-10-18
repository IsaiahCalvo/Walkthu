// @vitest-environment jsdom
import {render,fireEvent,cleanup} from "@testing-library/react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {useSurveySelectionPolicy} from "./use-survey-selection-policy";
import type {ToolId} from "../viewer-toolbar";
function Harness({tool,clear,isActive=true}:{tool:ToolId;clear:()=>void;isActive?:boolean}){useSurveySelectionPolicy({tool,isActive,clear});return <input aria-label="Editor"/>;}
afterEach(cleanup);
describe("Survey selection lifecycle",()=>{
 it("keeps picks between Select and Pan and clears them for drawing or leaving Text Select",()=>{
  const clear=vi.fn();const {rerender}=render(<Harness tool="select" clear={clear}/>);
  rerender(<Harness tool="pan" clear={clear}/>);expect(clear).not.toHaveBeenCalled();
  rerender(<Harness tool="pen" clear={clear}/>);expect(clear).toHaveBeenCalledTimes(1);
  rerender(<Harness tool="text-select" clear={clear}/>);expect(clear).toHaveBeenCalledTimes(1);
  rerender(<Harness tool="select" clear={clear}/>);expect(clear).toHaveBeenCalledTimes(2);
 });
 it("lets an editor or an already-handled Escape keep ownership",()=>{
  const clear=vi.fn();const {getByLabelText}=render(<Harness tool="select" clear={clear}/>);
  fireEvent.keyDown(getByLabelText("Editor"),{key:"Escape"});expect(clear).not.toHaveBeenCalled();
  const handled=new KeyboardEvent("keydown",{key:"Escape",cancelable:true});handled.preventDefault();window.dispatchEvent(handled);expect(clear).not.toHaveBeenCalled();
  fireEvent.keyDown(window,{key:"Escape"});expect(clear).toHaveBeenCalledTimes(1);
 });
 it("leaves an inactive viewer's selection alone",()=>{
  const clear=vi.fn();const {rerender}=render(<Harness tool="select" clear={clear} isActive={false}/>);
  rerender(<Harness tool="pen" clear={clear} isActive={false}/>);fireEvent.keyDown(window,{key:"Escape"});expect(clear).not.toHaveBeenCalled();
 });
});
