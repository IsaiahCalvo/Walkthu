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

import {importedEditAppearance} from './imported-edit-appearance';
it.each(['0 G','0 1 0 0 K'])('recolors %s source paint and keeps a filled cloud path through saved PDF bytes',async sourceColor=>{
 const doc=await PDFDocument.create();doc.addPage([100,100]);const source=doc.context.flateStream(`${sourceColor} 2 w 0 0 40 40 re S`,{Type:'XObject',Subtype:'Form',BBox:[0,0,40,40],Resources:{}});
 const recolored=doc.context.register(importedEditAppearance(doc,source,{color:'#ff0000'},'Square',0));const cloud=doc.context.register(importedEditAppearance(doc,source,{color:'#ff0000',lineStyle:'cloud',fillColor:'#00ff00'},'Square',0));
 const reopened=await PDFDocument.load(await doc.save());const content=(ref:typeof recolored)=>Buffer.from(decodePDFRawStream(reopened.context.lookup(ref) as PDFRawStream).decode()).toString();
 expect(content(recolored)).not.toContain(sourceColor);expect(content(recolored)).toContain('1 0 0 RG');expect(content(cloud)).toMatch(/\bc\b/);expect(content(cloud)).toMatch(/\bf\b/);
});
it('uses the same semantic shape path as the screen for nested device-color APs and preserves source fill',async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage([200,200]);const child=doc.context.register(doc.context.flateStream('0 G 0 0 40 40 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,40,40],Resources:{}}));const ap=doc.context.register(doc.context.flateStream('/Child Do',{Type:'XObject',Subtype:'Form',BBox:[0,0,40,40],Resources:{XObject:{Child:child}}}));const ref=doc.context.register(doc.context.obj({Subtype:'Square',Rect:[20,20,60,60],C:[0,1,0,0],IC:[0,1,0],BS:{W:2},AP:{N:ap}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));
 applyImportedPdfAnnotationEdits(doc,[{sourceId:`${ref.objectNumber}R`,box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2},rotationDeg:0,hidden:false,style:{color:'#ff0000'},revision:1,updatedAt:'2026-10-25T00:00:00Z',pageIndex:0} as ConfirmedImportedPdfAnnotationEdit]);
 const reopened=await PDFDocument.load(await doc.save()),annotation=reopened.context.lookup(ref) as PDFDict,normal=(annotation.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFRawStream,content=Buffer.from(decodePDFRawStream(normal).decode()).toString();expect(content).not.toContain('/Child Do');expect(content).toContain('1 0 0 RG');expect(content).toContain('0 1 0 rg');expect(content).toContain('2 w');
});
it.each(['Square','Circle'])('keeps a nonzero %s BBox and Matrix aligned after a color-only save/reopen',async subtype=>{
 for(const matrix of [[1,0,0,1,0,0],[2,0,0,2,-200,-200]]){
  const doc=await PDFDocument.create(),page=doc.addPage([200,200]);const ap=doc.context.register(doc.context.flateStream('0 G 2 w 100 100 40 40 re S',{Type:'XObject',Subtype:'Form',BBox:[100,100,140,140],Matrix:matrix,Resources:{}}));const ref=doc.context.register(doc.context.obj({Type:'Annot',Subtype:subtype,Rect:[20,20,60,60],C:[0,0,0],BS:{W:2},AP:{N:ap}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));
  applyImportedPdfAnnotationEdits(doc,[{sourceId:`${ref.objectNumber}R`,box:{leftPct:.1,topPct:.7,widthPct:.2,heightPct:.2},rotationDeg:0,hidden:false,style:{color:'#ff0000'},revision:1,updatedAt:'2026-10-25T00:00:00Z',pageIndex:0} as ConfirmedImportedPdfAnnotationEdit]);const reopened=await PDFDocument.load(await doc.save()),annotation=reopened.context.lookup(ref) as PDFDict,normal=(annotation.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFRawStream,content=Buffer.from(decodePDFRawStream(normal).decode()).toString();
  expect((normal.dict.lookup(PDFName.of('BBox')) as PDFArray).asArray().map(v=>(v as PDFNumber).asNumber())).toEqual([100,100,140,140]);expect((normal.dict.lookup(PDFName.of('Matrix')) as PDFArray).asArray().map(v=>(v as PDFNumber).asNumber())).toEqual(matrix);expect(content).toContain('1 0 0 1 100 100 cm');expect(content).toContain('1 0 0 RG');
 }
});
it.each([1,.6])('retains an untouched distinctive FreeText AP when a copy carries source opacity %s',async opacity=>{
 const doc=await PDFDocument.create(),page=doc.addPage([200,200]);const content='/OriginalAlpha gs BT /DistinctiveFace 23 Tf 0.2 0.4 0.8 rg 4 20 Td (Original AP text) Tj ET';const ap=doc.context.register(doc.context.flateStream(content,{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{Font:{DistinctiveFace:{Type:'Font',Subtype:'Type1',BaseFont:'Courier-BoldOblique'}},ExtGState:{OriginalAlpha:{Type:'ExtGState',CA:opacity,ca:opacity}}}}));const ref=doc.context.register(doc.context.obj({Subtype:'FreeText',Rect:[20,20,100,60],CA:opacity,AP:{N:ap}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));
 applyImportedPdfAnnotationEdits(doc,[{sourceId:'copy:11111111-1111-4111-8111-111111111111',copySourceId:`${ref.objectNumber}R`,box:{leftPct:.1,topPct:.5,widthPct:.4,heightPct:.2},rotationDeg:0,hidden:false,style:{opacity,locked:false,order:1024},revision:1,updatedAt:'2026-10-25T00:00:00Z',pageIndex:0} as ConfirmedImportedPdfAnnotationEdit]);const output=await PDFDocument.load(await doc.save());const annots=output.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray;const copy=output.context.lookup(annots.get(1)) as PDFDict;const normal=(copy.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFRawStream;expect(Buffer.from(decodePDFRawStream(normal).decode()).toString()).toBe(content);expect((normal.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('Font'))).toBeInstanceOf(PDFDict);
});
it('keeps a genuinely changed opacity in the saved Square paint',async()=>{const doc=await PDFDocument.create();doc.addPage([100,100]);const ap=doc.context.flateStream('0 G 0 0 40 40 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,40,40],Resources:{}});const ref=doc.context.register(importedEditAppearance(doc,ap,{opacity:.3},'Square',0,{opacity:.6}));const output=await PDFDocument.load(await doc.save()),paint=output.context.lookup(ref) as PDFRawStream;expect(Buffer.from(decodePDFRawStream(paint).decode()).toString()).toContain('/WalkthruPaint gs');const state=((paint.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('ExtGState')) as PDFDict).lookup(PDFName.of('WalkthruPaint')) as PDFDict;expect((state.lookup(PDFName.of('CA')) as PDFNumber).asNumber()).toBe(.3);});

it('changes only a FreeText border without changing glyph sizes or background paint',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);
 const source=doc.context.flateStream('0.9 0.8 0.7 rg 0 0 80 40 re f 0 0 1 RG 2 w 0 0 80 40 re S BT /Original 16 Tf 0.1 0.2 0.3 rg (first) Tj /Original 12 Tf (second) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Matrix:[1,0,0,1,0,0],Resources:{Font:{Original:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica-Bold'}}}});
 const output=importedEditAppearance(doc,source,{color:'#ff0000',widthPx:8},'FreeText',0);
 const content=Buffer.from(decodePDFRawStream(output).decode()).toString();
 expect(content).toContain('/Original 16 Tf');expect(content).toContain('/Original 12 Tf');
 expect(content).toContain('0.9 0.8 0.7 rg');expect(content).toContain('0.1 0.2 0.3 rg');expect(content).toContain('1 0 0 RG');expect(content).toContain('6 w');
 expect(Buffer.from(decodePDFRawStream(source).decode()).toString()).toContain('0 0 1 RG');
});
it.each([1,.6])('overrides inner FreeText alpha from %s without mutating the source resource',async opacity=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const state=doc.context.obj({Type:'ExtGState',CA:opacity,ca:opacity});
 const source=doc.context.flateStream('/Original gs BT /F 16 Tf (text) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[10,20,90,60],Matrix:[1,0,0,1,0,0],Resources:{Font:{F:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica'}},ExtGState:{Original:state}}});
 const output=importedEditAppearance(doc,source,{opacity:.3},'FreeText',0,{opacity});
 const states=((output.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('ExtGState')) as PDFDict);
 expect(((states.lookup(PDFName.of('Original')) as PDFDict).lookup(PDFName.of('ca')) as PDFNumber).asNumber()).toBe(.3);
 expect((state.lookup(PDFName.of('ca')) as PDFNumber).asNumber()).toBe(opacity);
 expect((output.dict.lookup(PDFName.of('BBox')) as PDFArray).asArray().map(n=>(n as PDFNumber).asNumber())).toEqual([10,20,90,60]);
});
it('edits only FreeText paint operators, preserving literal text, fonts and independent fill',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const body='0.9 0.8 0.7 rg 0 0 80 40 re f 0 0 1 RG 2 w 0 0 80 40 re S BT /Original 16 Tf 0.1 0.2 0.3 rg (literal 0 0 1 rg and nested \\(word\\)) Tj ET';
 const source=doc.context.flateStream(body,{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{}});
 const text=importedEditAppearance(doc,source,{text:{color:'#ff0000'}},'FreeText',0);const content=Buffer.from(decodePDFRawStream(text).decode()).toString();expect(content).toContain('0.9 0.8 0.7 rg');expect(content).toContain('BT 1 0 0 rg /Original 16 Tf 1 0 0 rg');expect(content).toContain('(literal 0 0 1 rg and nested \\(word\\))');
 const clear=importedEditAppearance(doc,source,{fillColor:'none'},'FreeText',0);expect(Buffer.from(decodePDFRawStream(clear).decode()).toString()).toContain('0 0 80 40 re n');
 const cloud=importedEditAppearance(doc,source,{lineStyle:'cloud',widthPx:4},'FreeText',0,{color:'#0000ff',fillColor:'#ffffcc',opacity:1});const cloudText=Buffer.from(decodePDFRawStream(cloud).decode()).toString();expect(cloudText).toContain('/Original 16 Tf');expect(cloudText).toContain('/WalkthruBorder gs');expect(cloudText).toMatch(/\bc\b/);
});
it('writes a uniform intentional FreeText edit using the copied source text layout and font variants',async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage([300,300]);const ap=doc.context.register(doc.context.flateStream('BT /Original 16 Tf (old) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,160,80],Resources:{Font:{Original:{Type:'Font',Subtype:'Type1',BaseFont:'Courier'}}}}));
 const ref=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'FreeText',Rect:[20,20,180,100],DA:PDFString.of('/Original 16 Tf 0 0 1 rg'),Contents:PDFString.of('old'),C:[1,0,0],IC:[1,1,.8],AP:{N:ap}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));
 applyImportedPdfAnnotationEdits(doc,[{sourceId:`${ref.objectNumber}R`,box:{leftPct:.1,topPct:.1,widthPct:.6,heightPct:.3},rotationDeg:0,hidden:false,style:{text:{value:'New text\nSecond line',fontSizePx:24,fontFamily:'Times New Roman',bold:true,italic:true,underline:true,strike:true,textAlign:'right',verticalAlign:'bottom',color:'#123456'},widthPx:8,fillColor:'#abcdef'},revision:1,updatedAt:'2026-10-25T00:00:00Z',pageIndex:0} as ConfirmedImportedPdfAnnotationEdit]);
 const reopened=await PDFDocument.load(await doc.save()),annotation=reopened.context.lookup(ref) as PDFDict,wrapper=(annotation.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N')) as PDFRawStream,normal=((wrapper.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict).lookup(PDFName.of('Content')) as PDFRawStream,content=Buffer.from(decodePDFRawStream(normal).decode()).toString();
 expect((annotation.lookup(PDFName.of('Contents')) as PDFHexString).decodeText()).toBe('New text\nSecond line');expect(content).toContain('18 Tf');expect(content).toContain('6 w');expect(content).not.toContain('(old)');
 const fonts=(normal.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('Font')) as PDFDict;expect(fonts.keys().map(key=>(fonts.lookup(key) as PDFDict).lookup(PDFName.of('BaseFont'))?.toString())).toContain('/Times-BoldItalic');
});
import {PDFString,PDFHexString} from 'pdf-lib';
it.each(['FreeText','Square','Circle'])('changes %s cloud bumps with the copied source helper',async subtype=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const source=doc.context.flateStream('0 0 80 40 re S BT /Original 16 Tf (original) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,400,200],Resources:{Font:{Original:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica-Bold'}}}});
 const read=(bump:number)=>Buffer.from(decodePDFRawStream(importedEditAppearance(doc,source,{lineStyle:'cloud',...{cloudIntensity:bump}},subtype,0)).decode()).toString();
 expect(read(8)).not.toBe(read(2));if(subtype==='FreeText')expect(read(8)).toContain('/Original 16 Tf (original) Tj');
});
it('changes dash operators without altering strings, comments, or nested Form glyph bytes',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);
 const glyph='BT /F 16 Tf (literal [3] 0 d) Tj [(array [3] 0 d) % ] ET [3] 0 d\n 4 (tail)] TJ ET';
 const child=doc.context.flateStream(`[3] 0 d 0 0 80 40 re S ${glyph}\n% literal [3] 0 d\n`,{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{}});
 const source=doc.context.flateStream('/Child Do',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{XObject:{Child:doc.context.register(child)}}});
 const output=importedEditAppearance(doc,source,{lineStyle:'dashed',widthPx:8},'FreeText',0);
 const edited=((output.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict).lookup(PDFName.of('Child')) as PDFRawStream;
 const content=Buffer.from(decodePDFRawStream(edited).decode()).toString();expect(content).toContain(glyph);expect(content).toContain('% literal [3] 0 d');expect(content).toContain('q 6 w [24 15] 0 d S Q');
});
it('paints missing default border state and adds an originally absent FreeText background',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const glyph='BT /F 16 Tf (text) Tj ET',source=doc.context.flateStream(`0 0 80 40 re S ${glyph}`,{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{Font:{F:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica'}}}});
 const edited=importedEditAppearance(doc,source,{color:'#ff0000',widthPx:8,fillColor:'#00ff00'},'FreeText',0);
 const content=Buffer.from(decodePDFRawStream(edited).decode()).toString();expect(content).toContain('1 0 0 RG');expect(content).toContain('6 w');expect(content).toContain('0 1 0 rg');expect(content).toMatch(/0 0 80 40 re f/);expect(content).toContain(glyph);expect((edited.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('Font'))?.toString()).toBe((source.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('Font'))?.toString());
});
it('keeps inherited glyph paint separate from background and border state',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const source=doc.context.flateStream('0.1 0.2 0.3 rg 0.4 0.5 0.6 RG 2 w [3] 0 d 0 0 80 40 re B BT /F 16 Tf (inherited ink) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{}});
 const edited=importedEditAppearance(doc,source,{color:'#ff0000',fillColor:'#00ff00',widthPx:8,lineStyle:'dashed'},'FreeText',0);
 const body=Buffer.from(decodePDFRawStream(edited).decode()).toString();expect(body).toMatch(/^0\.1 0\.2 0\.3 rg 0\.4 0\.5 0\.6 RG 2 w \[3\] 0 d/);expect(body).toContain('q 1 0 0 RG 6 w [24 15] 0 d 0 1 0 rg /WalkthruFill gs B Q BT /F 16 Tf (inherited ink) Tj ET');
});
it('replaces only the transformed logical box and retains unrelated paths in reused nested Forms',async()=>{
 const doc=await PDFDocument.create();doc.addPage([400,400]);
 const child=doc.context.flateStream('0 0 80 40 re S 10 10 10 10 re S BT /F 12 Tf (same glyphs) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Matrix:[2,0,0,2,10,20],Resources:{}});
 const source=doc.context.flateStream('q /Child Do Q q 1 0 0 1 200 0 cm /Child Do Q',{Type:'XObject',Subtype:'Form',BBox:[10,20,170,100],Resources:{XObject:{Child:doc.context.register(child)}}});
 const edited=importedEditAppearance(doc,source,{lineStyle:'cloud'},'FreeText',0),objects=(edited.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict;
 const body=(name:string)=>Buffer.from(decodePDFRawStream(objects.lookup(PDFName.of(name)) as PDFRawStream).decode()).toString();
 expect(body('Child')).toContain('0 0 80 40 re n 10 10 10 10 re S');expect(body('ChildWalkthru1')).toContain('0 0 80 40 re S 10 10 10 10 re S');expect(body('Child')).toContain('(same glyphs) Tj');
});
it('carries text role through nested Forms and restores it after a q/Q box role',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);
 const child=doc.context.flateStream('q /Border gs 0 0 80 40 re S Q 8 8 m 50 8 l S',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{ExtGState:{Border:{CA:1}}}});
 const source=doc.context.flateStream('/Text gs /Child Do',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{ExtGState:{Text:{CA:1}},XObject:{Child:doc.context.register(child)}}});
 const edited=importedEditAppearance(doc,source,{lineStyle:'cloud',text:{color:'#ff0000'}},'FreeText',0),objects=(edited.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict;
 const body=Buffer.from(decodePDFRawStream(objects.lookup(PDFName.of('Child')) as PDFRawStream).decode()).toString();expect(body).toContain('re n Q 8 8 m 50 8 l q 1 0 0 RG S Q');
});
it('bounds distinct nested Form copies and leaves the source graph intact on budget failure',async()=>{
 const doc=await PDFDocument.create(),child=doc.context.flateStream('0 0 1 1 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,1,1],Resources:{}});
 const calls=Array.from({length:1001},(_,i)=>`q 1 0 0 1 ${i} 0 cm /Child Do Q`).join('\n');
 const source=doc.context.flateStream(calls,{Type:'XObject',Subtype:'Form',BBox:[0,0,1002,10],Resources:{XObject:{Child:doc.context.register(child)}}}),before=source.dict.toString(),bytes=source.contents.slice(),childBytes=child.contents.slice();
 expect(()=>importedEditAppearance(doc,source,{lineStyle:'cloud'},'FreeText',0)).toThrow('generated-object budget');
 expect(source.dict.toString()).toBe(before);expect(source.contents).toEqual(bytes);expect(child.contents).toEqual(childBytes);
});
it('reuses equivalent nested placements and preserves escaped PDF resource names',async()=>{
 const doc=await PDFDocument.create(),child=doc.context.flateStream('0 0 80 40 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{}});
 const source=doc.context.flateStream('/Child#20Form Do /Child#20Form Do',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{XObject:{'Child Form':doc.context.register(child)}}});
 const edited=importedEditAppearance(doc,source,{lineStyle:'cloud'},'FreeText',0),objects=(edited.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict;
 expect(objects.keys()).toHaveLength(1);expect(Buffer.from(decodePDFRawStream(objects.lookup(PDFName.of('Child Form')) as PDFRawStream).decode()).toString()).toContain('re n');
 expect(Buffer.from(decodePDFRawStream(edited).decode()).toString()).toContain('/Child#20Form Do /Child#20Form Do');
});
it('edits an ordinary half-stroke inset border without changing smaller paths or glyph bytes',async()=>{
 const doc=await PDFDocument.create();doc.addPage([200,200]);const glyph='BT /F 16 Tf 0 g (text) Tj ET';
 const source=doc.context.flateStream(`0 0 1 RG 2 w 1 1 78 38 re S 10 10 10 10 re S ${glyph} 8 8 m 50 8 l S`,{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Resources:{Font:{F:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica'}}}});
 const before=source.contents.slice(),edited=importedEditAppearance(doc,source,{color:'#ff0000',widthPx:8,lineStyle:'dashed'},'FreeText',0),body=Buffer.from(decodePDFRawStream(edited).decode()).toString();
 expect(body).toContain('1 1 78 38 re q 1 0 0 RG 6 w [24 15] 0 d S Q');expect(body).toContain(`10 10 10 10 re S ${glyph} 8 8 m 50 8 l S`);expect(source.contents).toEqual(before);
});
it('recognizes the inset using inherited source width through q/Q, a Form Matrix, and local CTM',async()=>{
 const doc=await PDFDocument.create();doc.addPage([300,300]);
 const child=doc.context.flateStream('q 1 0 0 1 5 7 cm -4 -6 78 38 re S 5 3 10 10 re S Q /Text gs 8 8 m 50 8 l S',{Type:'XObject',Subtype:'Form',BBox:[0,0,80,40],Matrix:[2,0,0,2,10,20],Resources:{ExtGState:{Text:{CA:1}}}});
 const source=doc.context.flateStream('2 w q 6 w Q /Child Do',{Type:'XObject',Subtype:'Form',BBox:[10,20,170,100],Resources:{XObject:{Child:doc.context.register(child)}}});
 const edited=importedEditAppearance(doc,source,{color:'#ff0000',widthPx:8,lineStyle:'dashed'},'FreeText',0),objects=(edited.dict.lookup(PDFName.of('Resources')) as PDFDict).lookup(PDFName.of('XObject')) as PDFDict,body=Buffer.from(decodePDFRawStream(objects.lookup(PDFName.of('Child')) as PDFRawStream).decode()).toString();
 expect(body).toContain('-4 -6 78 38 re q 1 0 0 RG 6 w [24 15] 0 d S Q');expect(body).toContain('5 3 10 10 re S Q /Text gs 8 8 m 50 8 l S');
});
