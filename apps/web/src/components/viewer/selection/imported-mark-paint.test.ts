import {describe,it,expect} from "vitest";
import {importedMarkPaintStroke,transformImportedMark} from "./imported-mark-paint";
import {applyImportedPdfAnnotationEdits} from "../pdf-imported-annotation-edits";
import type {PdfImportedAnnotation} from "../pdf-imported-annotations";
const square:PdfImportedAnnotation={id:"12R",subtype:"Square",label:"Box",contents:"",left:10,top:20,width:40,height:30,rotation:0,metadata:{color:"#0000ff",borderWidth:2},originalRect:[10,20,50,50]};
describe("imported selected paint",()=>{
 it("renders saved border/fill styles and converts host width to PDF page units",()=>{expect(importedMarkPaintStroke({...square,style:{color:"#ff0000",fillColor:"#00ff00",fillOpacity:.5,widthPx:8}})).toMatchObject({color:"#ff0000",widthPx:6,shape:{kind:"rect",fillColor:"#00ff00",fillOpacity:.5}});});
 it("recreates an independent persisted copy and its styles from the immutable source after reload",()=>{const copy=applyImportedPdfAnnotationEdits([square],[{sourceId:"copy:11111111-1111-4111-8111-111111111111",copySourceId:"12R",style:{color:"#ff0000",locked:true},box:{leftPct:.5,topPct:.5,widthPct:.2,heightPct:.2},rotationDeg:15,hidden:false,revision:1,updatedAt:"2026-10-25T00:00:00Z"}],100,100);expect(copy).toHaveLength(2);expect(copy[0]).toEqual(square);expect(copy[1]).toMatchObject({left:50,top:50,width:20,height:20,rotation:15,style:{color:"#ff0000",locked:true},editRevision:1});});
 it("resizes the imported member in the same union coordinate system",()=>{expect(transformImportedMark(square,{kind:"resize",anchorX:0,anchorY:0,scaleX:2,scaleY:3})).toMatchObject({left:20,top:60,width:80,height:90});});
});
