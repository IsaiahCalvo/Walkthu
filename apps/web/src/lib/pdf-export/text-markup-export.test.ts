import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {PDFDocument,StandardFonts,degrees,PDFName,PDFRawStream,PDFArray,PDFDict,decodePDFRawStream} from 'pdf-lib';
import {init} from '@embedpdf/pdfium';
import {PdfiumNative} from '@embedpdf/engines/pdfium';
import {bakeAnnotationsIntoPdf} from './bake-annotations';
import {applyTextRedactions} from './apply-text-redactions';
import {readAnnotationsFromBytes} from './pdf-read-back.test-helper';
import {buildTextMarkupStroke} from '@/components/viewer/text-markup/text-markup-model';
import {mapSourceAnnotation} from './annotation-mapping';
import {normalizeAnnotationStroke} from '../annotation-mutation';
const quad=[{xPct:.1,yPct:.15},{xPct:.7,yPct:.15},{xPct:.1,yPct:.3},{xPct:.7,yPct:.3}] as const;
let engine:PdfiumNative;
beforeAll(async()=>{engine=new PdfiumNative(await init({wasmBinary:new Uint8Array(await readFile(new URL('../../../public/embedpdf/pdfium.wasm',import.meta.url))).buffer}),{fontFallback:null});});
afterAll(async()=>{await engine?.destroy().toPromise();});
async function source(){const doc=await PDFDocument.create();const page=doc.addPage([400,300]);const font=await doc.embedFont(StandardFonts.Helvetica);page.drawText('SECRET123',{x:40,y:225,size:16,font});page.drawText('KEEP456',{x:40,y:80,size:16,font});return doc.save();}
function markup(kind:'highlight'|'underline'|'squiggly'|'strikeout'|'redact'|'link'){
 const stroke=normalizeAnnotationStroke(buildTextMarkupStroke({kind,quads:[[...quad]],text:kind==='redact'?'':'SECRET123',...(kind==='link'?{url:'https://example.com'}:{}),...(kind==='redact'?{applied:false}:{})}));if(!stroke.ok)throw new Error('invalid');return mapSourceAnnotation({id:'walkthru-text-mark',kind:'pen',stroke:stroke.value});
}
describe('native text markup export',()=>{
 it('writes each correct PDF subtype, quad and appearance',async()=>{
  const kinds=['highlight','underline','squiggly','strikeout','link','redact'] as const;
  for(const kind of kinds){const output=await bakeAnnotationsIntoPdf(await source(),{1:markup(kind)}) as Uint8Array;const rows=await readAnnotationsFromBytes(output);expect(rows).toHaveLength(1);expect(rows[0].subtype).toBe({highlight:'Highlight',underline:'Underline',squiggly:'Squiggly',strikeout:'StrikeOut',link:'Link',redact:'Redact'}[kind]);expect(rows[0].quadPoints).toEqual([40,255,280,255,40,210,280,210]);expect(rows[0].hasNormalAppearance).toBe(true);}
 });
 it('writes intrinsic PDF rotation quads and then applies the page-view mirror',async()=>{
  const sourceDoc=await PDFDocument.load(await source());sourceDoc.getPage(0).setRotation(degrees(90));
  const intrinsic=await bakeAnnotationsIntoPdf(await sourceDoc.save(),{1:markup('underline')}) as Uint8Array;
  expect((await readAnnotationsFromBytes(intrinsic))[0].quadPoints).toEqual([60,30,60,210,120,30,120,210]);
  const mirrored=await bakeAnnotationsIntoPdf(await source(),{1:markup('underline')},{pageLayout:[{pageIndex:0,rotation:90,mirrorH:true}]}) as Uint8Array;
  expect((await readAnnotationsFromBytes(mirrored))[0].quadPoints).toEqual([40,45,280,45,40,90,280,90]);
 });
 it('flattens same-paint Solid highlights as one mask instead of stacking native highlights',async()=>{
  const entries=markup('highlight').map(a=>({...a,overlapMode:'uniform' as const}));
  const output=await bakeAnnotationsIntoPdf(await source(),{1:[...entries,...entries.map(a=>({...a,id:'second-mark'}))]}) as Uint8Array;
  expect(await readAnnotationsFromBytes(output)).toEqual([]);
  const doc=await engine.openDocumentBuffer({id:'uniform-check',content:output.slice().buffer}).toPromise();expect(await engine.extractText(doc,[0]).toPromise()).toContain('SECRET123');await engine.closeDocument(doc).toPromise();
 });
 it('removes redacted native content and its old stream, retaining other text',async()=>{
  const marked=await bakeAnnotationsIntoPdf(await source(),{1:markup('redact')},{pageLayout:[{pageIndex:0,rotation:90,mirrorH:true}]}) as Uint8Array;
  const output=await applyTextRedactions(marked,new Set(['walkthru-text-mark']),undefined,engine);
  const doc=await engine.openDocumentBuffer({id:'check',content:output.slice().buffer}).toPromise();
  expect(await engine.extractText(doc,[0]).toPromise()).not.toContain('SECRET123');expect(await engine.extractText(doc,[0]).toPromise()).toContain('KEEP456');await engine.closeDocument(doc).toPromise();
  expect(await readAnnotationsFromBytes(output)).toEqual([]);
  const reloaded=await PDFDocument.load(output);for(const [,object]of reloaded.context.enumerateIndirectObjects())if(object instanceof PDFRawStream){const data=new TextDecoder().decode(decodePDFRawStream(object).decode());expect(data).not.toContain('SECRET123');expect(data.toUpperCase()).not.toContain(Buffer.from('SECRET123').toString('hex').toUpperCase());}
  expect(reloaded.getPage(0).node.get(PDFName.of('Contents'))).toBeTruthy();
 });
});

it.each([false,true])('keeps native destination on copied/blank stable page after insert and reorder (blank=%s)',async(blank)=>{
 const pageTarget={floorId:'11111111-1111-4111-8111-111111111111',assetId:'22222222-2222-4222-8222-222222222222',pageIndex:1000001};
 const entries=markup('link').map(a=>({...a,url:undefined,pageTarget}));
 const output=await bakeAnnotationsIntoPdf(await source(),{1:entries},{pageLayout:[{pageIndex:0},{pageIndex:1000001,sourcePageIndex:0,...(blank?{blank:true}:{})}],pageOrder:[1000001,0],documentIdentity:pageTarget}) as Uint8Array;
 const doc=await PDFDocument.load(output),link=doc.getPage(1).node.lookup(PDFName.of('Annots'),PDFArray).lookup(0,PDFDict),dest=link.lookup(PDFName.of('Dest'),PDFArray);
 expect(dest.get(0)).toEqual(doc.getPage(0).ref);
});
it.each([false,true])('rejects hidden page destinations instead of exporting a dangling reference (stable=%s)',async(stable)=>{
 const documentIdentity={floorId:'11111111-1111-4111-8111-111111111111',assetId:'22222222-2222-4222-8222-222222222222'};
 const entries=markup('link').map(a=>({...a,url:undefined,...(stable?{pageTarget:{...documentIdentity,pageIndex:0}}:{pageNumber:1})}));
 await expect(bakeAnnotationsIntoPdf(await source(),{1000002:entries},{documentIdentity,pageLayout:[{pageIndex:0,hidden:true},{pageIndex:1000001,sourcePageIndex:0}]})).rejects.toThrow(/missing|removed/);
});
it('rejects a stable target in another or replaced PDF',async()=>{
 const pageTarget={floorId:'11111111-1111-4111-8111-111111111111',assetId:'22222222-2222-4222-8222-222222222222',pageIndex:0};
 await expect(bakeAnnotationsIntoPdf(await source(),{1:markup('link').map(a=>({...a,url:undefined,pageTarget}))},{documentIdentity:{floorId:pageTarget.floorId,assetId:'33333333-3333-4333-8333-333333333333'}})).rejects.toThrow(/replaced PDF/);
});
