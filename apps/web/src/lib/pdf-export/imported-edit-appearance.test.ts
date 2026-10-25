import {describe,it,expect} from "vitest";
import {PDFDocument,PDFName,PDFArray,PDFDict,PDFRawStream,PDFNumber,decodePDFRawStream} from "pdf-lib";
import {applyImportedPdfAnnotationEdits} from "./imported-edit-bake";
import type {ConfirmedImportedPdfAnnotationEdit} from "./imported-edit-snapshot";
describe("selected imported PDF appearances",()=>{
 it("writes real border/fill/width/lock and independent copy appearances through save/reload",async()=>{
  const doc=await PDFDocument.create(),page=doc.addPage([200,400]);
  const ap=doc.context.register(doc.context.flateStream("0 0 1 RG 2 w 0 0 40 40 re S",{Type:"XObject",Subtype:"Form",BBox:[0,0,40,40],Resources:{}}));
  const original=doc.context.register(doc.context.obj({Type:"Annot",Subtype:"Square",Rect:[20,20,60,60],F:4,C:[0,0,1],AP:{N:ap}}));
  page.node.set(PDFName.of("Annots"),doc.context.obj([original]));
  const sourceId=`${original.objectNumber}R`;
  const edit={sourceId,box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.1},rotationDeg:0,hidden:false,revision:1,updatedAt:"2026-10-25T00:00:00Z",pageIndex:0} as ConfirmedImportedPdfAnnotationEdit;
  expect(applyImportedPdfAnnotationEdits(doc,[{...edit,style:{color:"#ff0000",fillColor:"#00ff00",widthPx:8,locked:true}},{...edit,sourceId:"copy:11111111-1111-4111-8111-111111111111",copySourceId:sourceId,box:{...edit.box,leftPct:.5},style:{color:"#0000ff",locked:false}}])).toEqual({removed:0,updated:2});
  const reopened=await PDFDocument.load(await doc.save()),annots=reopened.getPage(0).node.lookup(PDFName.of("Annots")) as PDFArray;
  expect(annots.size()).toBe(2);
  const originalDict=reopened.context.lookup(annots.get(0)) as PDFDict,copy=reopened.context.lookup(annots.get(1)) as PDFDict;
  expect((originalDict.lookup(PDFName.of("F")) as PDFNumber).asNumber()&128).toBe(128);
  const stream=(dict:PDFDict)=>(dict.lookup(PDFName.of("AP")) as PDFDict).lookup(PDFName.of("N")) as PDFRawStream;
  const content=(dict:PDFDict)=>Buffer.from(decodePDFRawStream(stream(dict)).decode()).toString();
  expect(content(originalDict)).toContain("1 0 0 RG");expect(content(originalDict)).toContain("0 1 0 rg");expect(content(originalDict)).toContain("6 w");
  expect(content(copy)).toContain("0 0 1 RG");expect(content(copy)).not.toContain("1 0 0 RG");
 });
 it("keeps rotated appearance and rectangle bounds finite",async()=>{
  const doc=await PDFDocument.create(),page=doc.addPage([200,400]);
  const ap=doc.context.register(doc.context.flateStream("0 0 40 20 re S",{Type:"XObject",Subtype:"Form",BBox:[0,0,40,20],Resources:{}})),ref=doc.context.register(doc.context.obj({Subtype:"Square",Rect:[20,20,60,40],AP:{N:ap}}));page.node.set(PDFName.of("Annots"),doc.context.obj([ref]));
  applyImportedPdfAnnotationEdits(doc,[{sourceId:`${ref.objectNumber}R`,box:{leftPct:.2,topPct:.2,widthPct:.2,heightPct:.05},rotationDeg:90,hidden:false,revision:1,updatedAt:"2026-10-25T00:00:00Z",pageIndex:0} as ConfirmedImportedPdfAnnotationEdit]);
  const dict=doc.context.lookup(ref) as PDFDict,rect=dict.lookup(PDFName.of("Rect")) as PDFArray,values=rect.asArray().map(n=>(n as PDFNumber).asNumber());
  expect(values.every(Number.isFinite)).toBe(true);expect(values[2]!-values[0]!).toBeCloseTo(20);expect(values[3]!-values[1]!).toBeCloseTo(40);
 });
});
