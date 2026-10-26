import {parseDrawingHistoryRow,projectDrawingHistory} from '@/lib/drawing-history';
import {describe,it,expect,vi} from 'vitest';
import * as thumbnails from '@/components/viewer/survey/utils/annotationBundle/thumbnails';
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

it.each([true,false])('keeps internal page links in original PDF order (stable=%s)',async stable=>{
 const doc=await PDFDocument.create();doc.addPage([300,400]);doc.addPage([300,400]);const bytes=await doc.save();
 const documentIdentity={floorId:'11111111-1111-4111-8111-111111111111',assetId:'22222222-2222-4222-8222-222222222222'};
 const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',format:'xfdf',fileName:'Plan',pageOrder:[1,0],documentIdentity,annotationsByPage:{1:[{type:'text-markup',id:'page-link',kind:'link',text:'private selection',quads:[quad],color:'#000000',opacity:1,...(stable?{pageTarget:{...documentIdentity,pageIndex:1}}:{pageNumber:2})}]}},fetchBytes(bytes),bake);
 const xml=await result.blob.text();expect(xml).toContain('<link page="0"');expect(xml).toContain('<GoTo>');expect(xml).toContain('<Fit Page="1"/>');expect(xml).not.toContain('private selection');
});

it.each(['line','polyline','polygon'] as const)('preserves %s dash metadata through native PDF and XFDF',async kind=>{
 const doc=await PDFDocument.create();doc.addPage([300,400]);const bytes=await doc.save();
 for(const lineStyle of ['dashed','dotted'] as const){
  const points=[{xPct:.1,yPct:.1},{xPct:.8,yPct:.2},{xPct:.6,yPct:.7},...(kind==='polygon'?[{xPct:.1,yPct:.1}]:[])];
  const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',format:'xfdf',fileName:'Plan',annotationsByPage:{1:[{type:'shape',id:'shape',stroke:{points,geometry:{type:'centerline',segments:[points]},color:'#123456',opacity:.7,widthPx:4,lineStyle,shape:{kind,arrowheadStyle:'none',startArrowheadStyle:'none'}}}]}},fetchBytes(bytes),bake);
  const xml=await result.blob.text();expect(xml).toContain('style="dash"');expect(xml).toContain(lineStyle==='dashed'?'dashes="12,7.5"':'dashes="0,6.6"');
 }
});

it.each(['xfdf','review'] as const)('refuses %s with included imported deletions but full PDF still removes them',async format=>{
 const doc=await PDFDocument.create(),page=doc.addPage([300,400]);doc.addPage([300,400]);const ref=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Square',Rect:[10,10,30,30],AP:{N:doc.context.register(doc.context.flateStream('0 0 20 20 re S',{Type:'XObject',Subtype:'Form',BBox:[0,0,20,20]}))}}));page.node.set(PDFName.of('Annots'),doc.context.obj([ref]));const bytes=await doc.save();
 const edit={walkthroughId:'w',floorId:'f',assetId:'a',sourceAssetId:'a',updatedAt:new Date().toISOString(),revision:1,pageIndex:0,sourceId:`${ref.objectNumber}R`,hidden:true,rotationDeg:0,box:{leftPct:.1,topPct:.1,widthPct:.2,heightPct:.2}};
 const request={sourceUrl:'/pdf',fileName:'Plan',format,annotationsByPage:{},importedEdits:[edit]};
 await expect(buildAnnotatedPdfBlob(request,fetchBytes(bytes),bake)).rejects.toThrow(/Export Annotated PDF.*delet/i);
 const pdf=await buildAnnotatedPdfBlob({...request,format:'pdf'},fetchBytes(bytes),bake);expect(pdf.removed).toBe(1);
 const read=await PDFDocument.load(await pdf.blob.arrayBuffer());expect(read.getPage(0).node.Annots()?.size()??0).toBe(0);
 // A deleted mark on a page excluded from this sidecar must not block it.
 const filtered=await buildAnnotatedPdfBlob({...request,format:'xfdf',pageOrder:[1]},fetchBytes(bytes),bake);expect(filtered.removed).toBe(0);
 const hidden=await buildAnnotatedPdfBlob({...request,format:'xfdf',pageLayout:[{pageIndex:0,hidden:true},{pageIndex:1}]},fetchBytes(bytes),bake);expect(hidden.removed).toBe(0);
 const undone=await buildAnnotatedPdfBlob({...request,format:'xfdf',importedEdits:[{...edit,hidden:false}]},fetchBytes(bytes),bake);expect(undone.removed).toBe(0);
});


it.each([true,false])('keeps projected history and honest coverage in the actual review ZIP (complete=%s)',async historyAvailable=>{
 // Only raster thumbnail drawing needs a browser; native bake, XFDF reader,
 // audit, manifest and ZIP writer all run here.
 const thumbnail=vi.spyOn(thumbnails,'renderBundleThumbnails').mockResolvedValue({files:[],pages:[1],truncated:false});
 try{
  const doc=await PDFDocument.create();doc.addPage([300,400]);doc.addPage([300,400]);const bytes=await doc.save();
  const history=parseDrawingHistoryRow({id:'confirmed-web-event',actor_id:'real-actor',actor_name:'Fixture Editor',floor_id:null,asset_id:null,page_index:null,direction:'commit',action_type:'edit',annotation_type:'mark',item_count:2,mark_ids:['this-pdf-mark','foreign-pdf-mark'],scopes:[{floorId:'floor',assetId:'asset',pageIndex:0,markIds:['this-pdf-mark'],itemCount:1},{floorId:'other',assetId:'other',pageIndex:9,markIds:['foreign-pdf-mark'],itemCount:1}],occurred_at:'2026-10-25T12:00:00Z'})!;
  const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',format:'review',fileName:'Plan',documentIdentity:{floorId:'floor',assetId:'asset'},pageOrder:[1,0],historyRows:projectDrawingHistory([history],'floor','asset'),historyAvailable,annotationsByPage:{1:[
   {type:'text-markup',id:'zip-link',kind:'link',text:'private selection',quads:[quad],color:'#000000',opacity:1,pageNumber:2},
   {type:'text',id:'zip-text',leftPct:.1,topPct:.3,widthPct:.4,heightPct:.2,callout:false,value:'Visible note',fontSizePx:16,color:'#000000',opacity:1,lineStyle:'dotted',format:{borderColor:'#0000ff',borderWidth:4,fillColor:'#ff0000'}}
  ]}},fetchBytes(bytes),bake);
  expect(result.blob.type).toBe('application/zip');expect(result.written).toBe(2);const archive=await result.blob.text();expect(archive).toContain('annotations.xfdf');expect(archive).toContain('<Fit Page="1"/>');expect(archive).toContain('style="dash"');expect(archive).toContain('dashes="1.5,3"');expect(archive).not.toContain('private selection');expect(archive).toContain('confirmed-web-event');expect(archive).toContain('this-pdf-mark');expect(archive).not.toContain('foreign-pdf-mark');expect(archive).toContain('real-actor');expect(archive).toContain('Recorded web drawing commands only');expect(archive).not.toContain('null days');expect(archive).toContain('response size limit');if(!historyAvailable)expect(archive).toContain('some changes may be missing');
 }finally{thumbnail.mockRestore();}
});
it('keeps cloud border metadata cloudy rather than dashed',async()=>{
 const doc=await PDFDocument.create();doc.addPage([300,400]);const bytes=await doc.save();
 const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',format:'xfdf',fileName:'Plan',annotationsByPage:{1:[{type:'text',id:'cloud-text',leftPct:.1,topPct:.3,widthPct:.4,heightPct:.2,callout:false,value:'Cloud note',fontSizePx:16,color:'#000000',opacity:1,lineStyle:'cloud',format:{borderWidth:4,fillColor:'#ff0000'}}]}},fetchBytes(bytes),bake);
 const xml=await result.blob.text();expect(xml).toContain('style="cloudy"');expect(xml).not.toContain('dashes=');
});
async function zipJson(blob:Blob,name:string){
 const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),decoder=new TextDecoder();
 for(let offset=0;offset+30<=bytes.length&&view.getUint32(offset,true)===0x04034b50;){
  const size=view.getUint32(offset+18,true),nameLength=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true),start=offset+30+nameLength+extra;
  if(decoder.decode(bytes.slice(offset+30,offset+30+nameLength))===name)return JSON.parse(decoder.decode(bytes.slice(start,start+size)));
  offset=start+size;
 }
 throw new Error(`Missing ZIP entry ${name}`);
}
it('uses each review PDF source ordinals and excludes hidden, copied, deleted and foreign asset scopes',async()=>{
 const thumbnail=vi.spyOn(thumbnails,'renderBundleThumbnails').mockResolvedValue({files:[],pages:[],truncated:false});
 try{
  const doc=await PDFDocument.create();for(let i=0;i<3;i++)doc.addPage([300,400]);const bytes=await doc.save();
  const scopes=[{floorId:'f',assetId:'a',pageIndex:2,markIds:['A3'],itemCount:1},{floorId:'f',assetId:'a',pageIndex:0,markIds:['hidden-A1'],itemCount:1},{floorId:'f',assetId:'a',pageIndex:1002001,markIds:['removed-copy'],itemCount:1},{floorId:'f',assetId:'old',pageIndex:2,markIds:['old-asset'],itemCount:1},{floorId:'g',assetId:'b',pageIndex:0,markIds:['B1'],itemCount:1}];
  const history=parseDrawingHistoryRow({id:'multi-event',actor_id:'actor',floor_id:null,asset_id:null,page_index:null,direction:'commit',action_type:'edit',annotation_type:'mark',item_count:5,mark_ids:scopes.flatMap(scope=>scope.markIds),scopes,occurred_at:'2026-10-25T12:00:00Z'})!;
  for(const [documentIdentity,pageOrder,pageLayout,wantedId,page] of [
   [{floorId:'f',assetId:'a'},[2,1,0],[{pageIndex:0,hidden:true},{pageIndex:1},{pageIndex:2}], 'A3',3],
   [{floorId:'g',assetId:'b'},[2,1,0],[], 'B1',1],
  ] as const){
   const result=await buildAnnotatedPdfBlob({sourceUrl:'/pdf',fileName:'Plan',format:'review',annotationsByPage:{},documentIdentity,pageOrder,pageLayout,historyRows:[history],historyAvailable:true},fetchBytes(bytes),bake);
   const audit=await zipJson(result.blob,'audit-log.json');expect(audit.events).toHaveLength(1);expect(audit.events[0]).toMatchObject({page,markIds:[wantedId]});expect(audit.events[0].summary).toContain('edited a mark');
   expect(JSON.stringify(audit)).not.toMatch(/hidden-A1|removed-copy|old-asset/);expect(JSON.stringify(audit)).not.toContain(wantedId==='A3'?'B1':'A3');
  }
  const copied={pageIndex:1002001,sourcePageIndex:0},request={sourceUrl:'/pdf',fileName:'Plan',annotationsByPage:{},documentIdentity:{floorId:'f',assetId:'a'},pageOrder:[2,1002001,0,1],pageLayout:[{pageIndex:2},copied,{pageIndex:0},{pageIndex:1}]};
  await expect(buildAnnotatedPdfBlob({...request,format:'review'},fetchBytes(bytes),bake)).rejects.toThrow('Markup-only files use the original PDF pages');
  const copiedPdf=await buildAnnotatedPdfBlob({...request,format:'pdf'},fetchBytes(bytes),bake);expect((await PDFDocument.load(await copiedPdf.blob.arrayBuffer())).getPageCount()).toBe(4);
 }finally{thumbnail.mockRestore();}
});
