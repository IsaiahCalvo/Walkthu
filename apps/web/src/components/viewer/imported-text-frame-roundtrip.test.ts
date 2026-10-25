import {expect,it,vi} from 'vitest';
import {PDFArray,PDFDict,PDFDocument,PDFName,PDFNumber,PDFRawStream,PDFString} from 'pdf-lib';
import {applyImportedPdfAnnotationEdits as bake} from '@/lib/pdf-export/imported-edit-bake';
import type {ConfirmedImportedPdfAnnotationEdit} from '@/lib/pdf-export/imported-edit-snapshot';
import {originalImportedDocument,withImportedCopyDefaults} from './imported-original-style-cache';
import {mapPdfAnnotation} from './pdf-imported-annotations';
import {applyImportedPdfAnnotationEdit,applyImportedPdfAnnotationEdits,importedPdfAnnotationProposal} from './pdf-imported-annotation-edits';
import {copyOriginFor} from './selection/selected-mark-clipboard';
import {importedOriginalStyle} from '@/lib/pdf-export/imported-original-style';
import {importedTextFormat} from './selection/imported-text-model';
const date='2026-10-25T00:00:00Z',wid='11111111-1111-4111-8111-111111111111',fid='22222222-2222-4222-8222-222222222222',aid='33333333-3333-4333-8333-333333333333';
async function fixture(marked=true){
 const pdf=await PDFDocument.create(),page=pdf.addPage([600,800]);
 const stream=pdf.context.flateStream('0 0 230 80 re S BT /F 16 Tf 8 50 Td (original) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[10,20,240,100],Matrix:[1,.2,.1,1,7,11],Resources:{Font:{F:{Type:'Font',Subtype:'Type1',BaseFont:'Helvetica'}}}});
 const ref=pdf.context.register(pdf.context.obj({Subtype:'FreeText',Rect:[100,300,330,380],DA:PDFString.of('/F 16 Tf 0 g'),Contents:PDFString.of('original'),AP:{N:pdf.context.register(stream)}}));page.node.set(PDFName.of('Annots'),pdf.context.obj([ref]));
 const id=`${ref.objectNumber}R`;
 if(marked)bake(pdf,[{sourceId:id,pageIndex:0,box:{leftPct:.2,topPct:.4,widthPct:230/600,heightPct:.1},rotationDeg:90,hidden:false,style:{lineStyle:'cloud',cloudIntensity:8},revision:1,updatedAt:date} as ConfirmedImportedPdfAnnotationEdit]);
 const bytes=await pdf.save(),document={getData:vi.fn(async()=>bytes),getPage:vi.fn()},parsed=await originalImportedDocument(document),dict=parsed.pdf.context.lookup(ref) as PDFDict,rect=(dict.lookup(PDFName.of('Rect')) as PDFArray).asArray().map(n=>(n as PDFNumber).asNumber());
 const frame=parsed.textFrames.get(`0:${id}`),style=parsed.styles.get(`0:${id}`);
 const mapped=mapPdfAnnotation({id,subtype:'FreeText',rect,textFrame:frame},0,{getViewport:()=>({width:800,height:3200/3,rotation:0,convertToViewportRectangle:r=>[r[0]!*4/3,(800-r[1]!)*4/3,r[2]!*4/3,(800-r[3]!)*4/3]})},'page',4/3)!;
 return {pdf,document,parsed,dict,id,mapped:{...mapped,sourceOpacity:style!.opacity,sourceText:style!.text,sourceTextStyle:style}};
}
it('recovers marked Cloud text dimensions and serializes only the saved rotation delta after confirmed reload',async()=>{
 const {mapped,dict,document}=await fixture();expect(mapped.width).toBeCloseTo(230*4/3);expect(mapped.height).toBeCloseTo(80*4/3);expect(mapped.rotation).toBe(90);expect(importedTextFormat(mapped).cloudIntensity).toBe(8);expect(mapped.sourceTextStyle!.lineStyle).toBe('cloud');
 expect((dict.lookup(PDFName.of('AP')) as PDFDict).lookup(PDFName.of('N'))).toBeInstanceOf(PDFRawStream);
 const proposal={...importedPdfAnnotationProposal(mapped,800,3200/3),rotationDeg:30};
 const saved={...proposal,revision:2,updatedAt:date};const effective=applyImportedPdfAnnotationEdit(mapped,saved,800,3200/3);
 expect(effective.rotation).toBe(120);expect(importedPdfAnnotationProposal(effective,800,3200/3).rotationDeg).toBe(30);
 expect(applyImportedPdfAnnotationEdit(effective,saved,800,3200/3).rotation).toBe(120);expect(document.getData).toHaveBeenCalledOnce();
});
it('hydrates a strict cross-page copy frame once while preserving its stored delta and snapshot',async()=>{
 const {mapped,document}=await fixture();const scope={walkthroughId:wid,floorId:fid,assetId:aid,sourceAssetId:aid,pageIndex:0};const origin=copyOriginFor({...mapped,rotation:120},scope);
 expect(origin.annotation).not.toHaveProperty('sourceTextFrame');expect(origin.annotation).not.toHaveProperty('sourceTextStyle');
 const edit={...importedPdfAnnotationProposal({...mapped,rotation:120},800,3200/3),sourceId:'copy:44444444-4444-4444-8444-444444444444',copySourceId:mapped.id,copyOrigin:origin,revision:3,updatedAt:date};
 const cold=applyImportedPdfAnnotationEdits([], [edit],1200,1600);expect(cold[0]!.rotation).toBe(30);
 const warm=await withImportedCopyDefaults(cold,async()=>document);expect(warm[0]!.rotation).toBe(120);expect(importedPdfAnnotationProposal(warm[0]!,1200,1600).rotationDeg).toBe(30);
 const twice=await withImportedCopyDefaults(warm,async()=>document);expect(twice[0]!.rotation).toBe(120);expect(twice[0]!.copyOrigin).toEqual(origin);
});
it('leaves unmarked AP matrices and old saved rotation rows on their original baseline',async()=>{
 const {mapped,parsed}=await fixture(false);expect(mapped.rotation).toBe(0);expect(mapped.sourceTextFrame).toBeUndefined();expect(parsed.textFrames.size).toBe(0);
 const edit={...importedPdfAnnotationProposal(mapped,800,3200/3),rotationDeg:30,revision:2,updatedAt:date};expect(applyImportedPdfAnnotationEdit(mapped,edit,800,3200/3).rotation).toBe(30);
});

it('re-exports a fresh marked Cloud format edit with source angle plus delta and unchanged logical size',async()=>{
 const {parsed,id}=await fixture();const input={sourceId:id,pageIndex:0,box:{leftPct:.2,topPct:.4,widthPct:230/600,heightPct:.1},rotationDeg:30,hidden:false,style:{text:{bold:true,fontSizePx:24}},revision:2,updatedAt:date} as ConfirmedImportedPdfAnnotationEdit;
 bake(parsed.pdf,[input]);const bytes=await parsed.pdf.save(),again=await originalImportedDocument({getData:async()=>bytes,getPage:vi.fn()});const frame=again.textFrames.get(`0:${id}`)!;
 expect(frame.reference.right-frame.reference.left).toBeCloseTo(230);expect(frame.reference.top-frame.reference.bottom).toBeCloseTo(80);
 expect(-Math.atan2(frame.matrix[1]!,frame.matrix[0]!)*180/Math.PI).toBeCloseTo(120);expect(again.styles.get(`0:${id}`)).toMatchObject({lineStyle:'cloud',cloudIntensity:8,text:{fontSizePx:24}});
});

it('reopens uniform text defaults from standard DA/DS/Q and font resources without stale source style',async()=>{
 const {parsed,id,dict}=await fixture();dict.set(PDFName.of('DS'),PDFString.of('font-family:Helvetica;font-size:12pt;color:#000000;text-align:left'));
 const text={fontFamily:'Times New Roman',fontSizePx:20*(4/3),bold:true,italic:true,underline:true,strike:true,color:'#123456',textAlign:'right' as const,verticalAlign:'bottom' as const};
 bake(parsed.pdf,[{sourceId:id,pageIndex:0,box:{leftPct:.2,topPct:.4,widthPct:230/600,heightPct:.1},rotationDeg:0,hidden:false,style:{text},revision:2,updatedAt:date} as ConfirmedImportedPdfAnnotationEdit]);
 const bytes=await parsed.pdf.save(),again=await originalImportedDocument({getData:async()=>bytes,getPage:vi.fn()});
 expect(again.styles.get(`0:${id}`)?.text).toMatchObject(text);
 const da=(dict.lookup(PDFName.of('DA')) as PDFString).decodeText(),fontName=da.match(/\/(\S+)\s/ )![1]!;
 const resources=dict.lookup(PDFName.of('DR')) as PDFDict,fonts=resources.lookup(PDFName.of('Font')) as PDFDict,font=fonts.lookup(PDFName.of(fontName)) as PDFDict;
 expect((font.lookup(PDFName.of('BaseFont')) as PDFName).decodeText()).toBe('Times-BoldItalic');expect((dict.lookup(PDFName.of('Q')) as PDFNumber).asNumber()).toBe(2);
 bake(parsed.pdf,[{sourceId:id,pageIndex:0,box:{leftPct:.2,topPct:.4,widthPct:230/600,heightPct:.1},rotationDeg:0,hidden:false,style:{text:{color:'#ee2200'}},revision:3,updatedAt:date} as ConfirmedImportedPdfAnnotationEdit]);
 const painted=await originalImportedDocument({getData:async()=>await parsed.pdf.save(),getPage:vi.fn()});expect(painted.styles.get(`0:${id}`)?.text).toMatchObject({...text,color:'#ee2200'});
 dict.delete(PDFName.of('DS'));expect(importedOriginalStyle(dict).text).toMatchObject({fontFamily:'Times-BoldItalic',fontSizePx:text.fontSizePx,bold:true,italic:true,textAlign:'right',color:'#ee2200'});
});
