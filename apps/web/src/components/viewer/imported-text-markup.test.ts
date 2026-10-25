import {it,expect} from 'vitest';
import {PDFDocument,PDFName,PDFString,StandardFonts} from 'pdf-lib';
import {readImportedTextMarkup,importedMarkupKind} from './imported-text-markup';
import {mapPdfAnnotation} from './pdf-imported-annotations';
it('matches real PDF.js text rather than annotation Contents across six exact subtypes',async()=>{
 const pdf=await PDFDocument.create(),page=pdf.addPage([400,400]),font=await pdf.embedFont(StandardFonts.Helvetica),text='Real PDF quote';
 page.drawText(text,{x:40,y:300,size:16,font});const width=font.widthOfTextAtSize(text,16);
 page.node.set(PDFName.of('Annots'),pdf.context.obj(['Highlight','Underline','StrikeOut','Squiggly','Redact','Link'].map(subtype=>pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:subtype,Rect:[40,300,40+width,316],QuadPoints:[40,316,40+width,316,40,300,40+width,300],Contents:PDFString.of('This is a comment, not the quote'),...(subtype==='Link'?{A:{S:'URI',URI:PDFString.of('https://example.com/')}}:{})})))));
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs'),doc=await getDocument({data:await pdf.save()}).promise;
 try{const proxy=await doc.getPage(1),content=await proxy.getTextContent(),annotations=await proxy.getAnnotations();for(const raw of annotations){if(!importedMarkupKind(raw.subtype))continue;const mapped=mapPdfAnnotation(raw,0,proxy,'floor:0',4/3)!;const markup=readImportedTextMarkup(raw,proxy.getViewport({scale:4/3}),content);expect(markup?.text).toBe(text);expect(markup?.quads[0]?.[0].xPct).toBeCloseTo(.1);expect(markup?.quads[0]?.[0].yPct).toBeCloseTo(.21);expect(mapped.id).toBe(raw.id);}
 expect(importedMarkupKind('Stamp')).toBeNull();expect(importedMarkupKind('HighlightExtra')).toBeNull();
 const unknown=readImportedTextMarkup({subtype:'Highlight',rect:[0,0,20,20],contents:'Fake quote'},proxy.getViewport({scale:1}),content);expect(unknown?.text).toBeUndefined();
 }finally{await doc.destroy();}
});
it('accepts nested and typed quads and respects RTL text range offsets',()=>{
 const viewport={width:100,height:100,convertToViewportPoint:(x:number,y:number)=>[x,y],convertToViewportRectangle:(r:number[])=>r};
 const content={items:[{str:'abcd',transform:[10,0,0,10,0,0],width:40,height:10,dir:'rtl'}]};
 for(const quadPoints of [new Float32Array([0,0,20,0,0,10,20,10]),[[{x:0,y:0},{x:20,y:0},{x:0,y:10},{x:20,y:10}]]])expect(readImportedTextMarkup({subtype:'Underline',quadPoints},viewport,content)?.text).toBe('cd');
});
import {vi} from 'vitest';
import {originalImportedDocument,withImportedCopyDefaults} from './imported-original-style-cache';
import {copyOriginFor} from './selection/selected-mark-clipboard';
import {bakeAnnotationsIntoPdf,type BakeResult} from '@/lib/pdf-export/bake-annotations';
import {importedMarkupTarget} from './imported-text-markup';
import type {ConfirmedImportedPdfAnnotationEdit} from '@/lib/pdf-export/imported-edit-snapshot';
async function sourceFixture(unit=1){const pdf=await PDFDocument.create(),page=pdf.addPage([400,400]),font=await pdf.embedFont(StandardFonts.Helvetica),text='Real PDF quote';page.node.set(PDFName.of('UserUnit'),pdf.context.obj(unit));page.drawText(text,{x:40,y:300,size:16,font});const width=font.widthOfTextAtSize(text,16),ap=pdf.context.register(pdf.context.flateStream('1 1 0 rg 0 0 120 16 re f',{Type:'XObject',Subtype:'Form',BBox:[0,0,120,16],Resources:{}})),ref=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Highlight',Rect:[40,300,40+width,316],QuadPoints:[40,316,40+width,316,40,300,40+width,300],Contents:PDFString.of('Comment'),CA:.35,C:[1,1,0],AP:{N:ap}}));page.node.set(PDFName.of('Annots'),pdf.context.obj([ref]));return {bytes:await pdf.save(),id:`${ref.objectNumber}R`,text};}
it.each([1,2])('recovers copied markup quads and real text from the shared original parse with UserUnit %i',async unit=>{
 const source=await sourceFixture(unit),{getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs'),doc=await getDocument({data:source.bytes.slice()}).promise;
 try{const page=await doc.getPage(1),raw=(await page.getAnnotations())[0]!,mark=mapPdfAnnotation(raw,0,page,'floor:0',4/3)!,getData=vi.fn(async()=>source.bytes.slice()),document={getData,getPage:(n:number)=>doc.getPage(n)},scope={walkthroughId:'11111111-1111-4111-8111-111111111111',floorId:'22222222-2222-4222-8222-222222222222',assetId:'33333333-3333-4333-8333-333333333333',sourceAssetId:'33333333-3333-4333-8333-333333333333',pageIndex:0},copy={...mark,id:'copy:44444444-4444-4444-8444-444444444444',left:mark.left+16,copyOrigin:copyOriginFor(mark,scope)};
 const [parsed,reloaded]=await Promise.all([originalImportedDocument(document),withImportedCopyDefaults([copy],async()=>document)]);expect(parsed.markups.size).toBe(1);expect(getData).toHaveBeenCalledTimes(1);expect(reloaded[0]!.sourceMarkup?.text).toBe(source.text);expect(reloaded[0]!.copyOrigin).toEqual(copy.copyOrigin);expect(importedMarkupTarget(reloaded[0]!,400*4/3*unit,400*4/3*unit)?.quads[0]?.[0].xPct).toBeCloseTo(.1+16/(400*4/3*unit));await withImportedCopyDefaults([copy],async()=>document);expect(getData).toHaveBeenCalledTimes(1);
 }finally{await doc.destroy();}
});
it('exports retained original plus added underline, replacement hide, restored AP',async()=>{
 const source=await sourceFixture(),{getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs'),doc=await getDocument({data:source.bytes.slice()}).promise;
 try{const page=await doc.getPage(1),raw=(await page.getAnnotations())[0]!,mark=readImportedTextMarkup(raw,page.getViewport({scale:1}),await page.getTextContent())!,edit={walkthroughId:'11111111-1111-4111-8111-111111111111',floorId:'22222222-2222-4222-8222-222222222222',assetId:'33333333-3333-4333-8333-333333333333',sourceAssetId:'33333333-3333-4333-8333-333333333333',pageIndex:0,sourceId:source.id,box:{leftPct:.1,topPct:.21,widthPct:(raw.rect[2]-raw.rect[0])/400,heightPct:.04},rotationDeg:0,hidden:true,revision:1,updatedAt:'2026-10-25T00:00:00Z'} satisfies ConfirmedImportedPdfAnnotationEdit;
 const inspect=async(bytes:Uint8Array)=>{const output=await getDocument({data:bytes}).promise;try{const p=await output.getPage(1);return {annotations:await p.getAnnotations(),text:(await p.getTextContent()).items.map(item=>'str'in item?item.str:'').join(' ')};}finally{await output.destroy();}};
 const added=await bakeAnnotationsIntoPdf(source.bytes,{1:[{type:'text-markup',id:'native-underline',...mark,text:mark.text??'',kind:'underline',color:'#ff0000',opacity:1}]},{returnAudit:true}) as BakeResult;expect((await inspect(added.bytes)).annotations.map(a=>a.subtype)).toEqual(['Highlight','Underline']);
 const replaced=await bakeAnnotationsIntoPdf(source.bytes,{1:[{type:'text-markup',id:'native-highlight',...mark,text:mark.text??'',color:'#ff0000',opacity:.35}]},{importedEdits:[edit],returnAudit:true}) as BakeResult;const updated=await inspect(replaced.bytes);expect(updated.annotations).toHaveLength(1);expect(Array.from(updated.annotations[0]!.color)).toEqual([255,0,0]);expect(updated.text).toContain(source.text);
 const restored=await bakeAnnotationsIntoPdf(source.bytes,{}, {importedEdits:[{...edit,hidden:false}],returnAudit:true}) as BakeResult;expect((await inspect(restored.bytes)).annotations[0]!.id).toBe(source.id);

 }finally{await doc.destroy();}
});
import {degrees,PDFDict,PDFArray} from 'pdf-lib';
import {importedPdfAnnotationProposal} from './pdf-imported-annotation-edits';
it.each([0,90,180,270])('restores the exact original markup dictionary/AP at rotation %i with UserUnit and rounded persisted coordinates',async rotation=>{
 const source=await sourceFixture(),pdf=await PDFDocument.load(source.bytes);pdf.getPage(0).setRotation(degrees(rotation));pdf.getPage(0).node.set(PDFName.of('UserUnit'),pdf.context.obj(2));const bytes=await pdf.save(),{getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs'),doc=await getDocument({data:bytes.slice()}).promise;
 try{const page=await doc.getPage(1),raw=(await page.getAnnotations())[0]!,viewport=page.getViewport({scale:4/3}),mapped=mapPdfAnnotation(raw,0,page,'floor:0',4/3)!;const proposal={...importedPdfAnnotationProposal(mapped,viewport.width,viewport.height),walkthroughId:'11111111-1111-4111-8111-111111111111',floorId:'22222222-2222-4222-8222-222222222222',assetId:'33333333-3333-4333-8333-333333333333',sourceAssetId:'33333333-3333-4333-8333-333333333333'},before=pdf.context.lookup((pdf.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray).get(0)) as PDFDict;
 for(const style of [undefined,{}]){const result=await bakeAnnotationsIntoPdf(bytes,{}, {importedEdits:[{...proposal,style,pageIndex:0,revision:1,updatedAt:'2026-10-25T00:00:00Z'} as ConfirmedImportedPdfAnnotationEdit],returnAudit:true}) as BakeResult;const reopened=await PDFDocument.load(result.bytes),after=reopened.context.lookup((reopened.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray).get(0)) as PDFDict;expect(after.toString()).toBe(before.toString());}
 await expect(bakeAnnotationsIntoPdf(bytes,{}, {importedEdits:[{...proposal,box:{...proposal.box,leftPct:proposal.box.leftPct+.01},pageIndex:0,revision:1,updatedAt:'2026-10-25T00:00:00Z'} as ConfirmedImportedPdfAnnotationEdit]})).rejects.toThrow('transformed imported');
 }finally{await doc.destroy();}
});
