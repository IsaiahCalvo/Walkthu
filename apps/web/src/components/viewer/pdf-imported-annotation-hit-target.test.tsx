// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfImportedAnnotationItem } from "./pdf-imported-annotation-overlay-components";
import type { PdfImportedAnnotation } from "./pdf-imported-annotations";

afterEach(cleanup);
it.each(["Square", "Circle"])("uses the visible %s shape rather than its empty bounding box for pointer hits", (subtype) => {
  const annotation = {id:"a",subtype,label:"Sample",contents:"",left:20,top:30,width:80,height:60,rotation:0,originalRect:[20,30,100,90],metadata:{borderWidth:2,color:"#0000ff"}} as PdfImportedAnnotation;
  const select=vi.fn();
  const view=render(<PdfImportedAnnotationItem annotation={annotation} selected={false} interactive userScale={1} pageKey="floor:0" onSelect={select} startDrag={()=>{}} moveDrag={()=>{}} stopDrag={()=>{}}/>);
  const target=view.container.querySelector("[data-pdf-imported-annotation-hit-target]")!;
  expect(target).not.toBeNull();
  expect(target.tagName).toBe(subtype==="Square"?"rect":"ellipse");
  expect(target.getAttribute("pointer-events")).toBe("stroke");
  expect(target.getAttribute("fill")).toBe("none");
  expect(screen.getByRole("button",{name:"Select imported PDF annotation: Sample"}).getAttribute("data-pdf-imported-annotation-points")).toBeTruthy();
  fireEvent.keyDown(screen.getByRole("button",{name:"Select imported PDF annotation: Sample"}),{key:"Enter"});
  expect(select).toHaveBeenCalledWith("a","replace");
  view.rerender(<PdfImportedAnnotationItem annotation={{...annotation,metadata:{...annotation.metadata,fillColor:"#ffffff"}}} selected={false} interactive userScale={1} pageKey="floor:0" onSelect={select} startDrag={()=>{}} moveDrag={()=>{}} stopDrag={()=>{}}/>);
  expect(view.container.querySelector("[data-pdf-imported-annotation-hit-target]")?.getAttribute("pointer-events")).toBe("all");
});
