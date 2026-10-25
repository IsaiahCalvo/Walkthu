import {describe,it,expect} from 'vitest';
import {PDFDocument,PDFName,PDFString} from 'pdf-lib';
import {buildAnnotatedPdfBlob,type BakePdfLike,type FetchLike} from './download-export';
import {bakeAnnotationsIntoPdf,type BakeResult} from './bake-annotations';
const bake:BakePdfLike=async (bytes,annotations,signal,importedEdits,pageOrder,pageLayout,documentIdentity)=>bakeAnnotationsIntoPdf(bytes,annotations,{returnAudit:true,signal,importedEdits,pageOrder,pageLayout,documentIdentity}) as Promise<BakeResult>;
const fetchBytes=(bytes:Uint8Array):FetchLike=>async()=>({ok:true,status:200,body:new ReadableStream({start(c){c.enqueue(bytes.slice());c.close();}})});
const quad:import('../annotation-text-markup').TextMarkupQuad=[{xPct:.1,yPct:.1},{xPct:.5,yPct:.1},{xPct:.1,yPct:.2},{xPct:.5,yPct:.2}];
describe('source-based sidecars',()=>{
 it('carries uniform highlights and redaction marks in XFDF without exposing selected text or changing source',async()=>{
  const doc=await PDFDocument.create();doc.addPage([300,400]);const bytes=await doc.save(),original=bytes.slice();
  const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',fileName:'Plan.pdf',format:'xfdf',annotationsByPage:{1:[{type:'text-markup',id:'h',kind:'highlight',text:'private selected text',quads:[quad],color:'#ffff00',opacity:.4,overlapMode:'uniform'},{type:'text-markup',id:'r',kind:'redact',text:'private selected text',quads:[quad],color:'#000000',opacity:1,applied:true}]}},fetchBytes(bytes),bake);
  const xml=await result.blob.text();expect(result.fileName).toBe('Plan.xfdf');expect(xml).not.toContain('private selected text');expect(xml).toContain('<highlight');expect(xml).toContain('<redact');expect(xml).toContain('name="h"');expect(bytes).toEqual(original);
 });
 it('does not duplicate an imported mark after page reorder',async()=>{
  const doc=await PDFDocument.create();const a=doc.addPage([300,400]);doc.addPage([300,400]);const annot=doc.context.obj({Type:'Annot',Subtype:'Square',Rect:[10,10,30,30],NM:PDFString.of('original')});a.node.set(PDFName.of('Annots'),doc.context.obj([doc.context.register(annot)]));const bytes=await doc.save();
  const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',fileName:'Plan',format:'xfdf',pageOrder:[1,0],annotationsByPage:{}},fetchBytes(bytes),bake);expect(await result.blob.text()).not.toContain('<square');
 });
});

it('exports changed source-native marks while retaining their existing name',async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage([300,400]);const appearance=doc.context.flateStream('0 0 20 20 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,20,20]});const ref=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Square',Rect:[10,10,30,30],NM:PDFString.of('existing'),AP:{N:doc.context.register(appearance)}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));const bytes=await doc.save();
 const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',fileName:'Plan',format:'xfdf',annotationsByPage:{},importedEdits:[{walkthroughId:'w',floorId:'f',assetId:'a',sourceAssetId:'a',updatedAt:new Date().toISOString(),revision:1,pageIndex:0,sourceId:`${ref.objectNumber}R`,hidden:false,rotationDeg:0,box:{leftPct:.3,topPct:.3,widthPct:.2,heightPct:.2}}]},fetchBytes(bytes),bake);const xml=await result.blob.text();expect(xml).toContain('<square');expect(xml).toContain('name="existing"');expect(xml).toContain('rect="90,200,150,280"');
});
it('keeps source sheet identity after the viewer reorders pages',async()=>{
 const doc=await PDFDocument.create();doc.addPage([300,400]);doc.addPage([300,400]);const bytes=await doc.save();const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',fileName:'Plan',format:'xfdf',pageOrder:[1,0],annotationsByPage:{1:[{type:'text-markup',id:'on-original-first-page',kind:'highlight',text:'',quads:[quad],color:'#ffff00',opacity:.4}]}},fetchBytes(bytes),bake);expect(await result.blob.text()).toContain('page="0"');
});
