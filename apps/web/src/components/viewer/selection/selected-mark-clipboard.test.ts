import {it,expect,vi} from 'vitest';
vi.mock('@/app/actions/selected-annotation-actions',()=>({commitSelectedAnnotationEditsAction:vi.fn()}));
import {copySelectedMarks,hasSelectedMarkClipboard,translatePastedStroke} from './selected-mark-clipboard';
import type {SelectedMarkHost} from './selected-mark-host';
it('snapshots only clipboard data when a live imported scope carries save callbacks',()=>{
 const scope={walkthroughId:'w',floorId:'f',assetId:'a',sourceAssetId:'s',pageIndex:0,recordAuthoritativeEdits:()=>{}};
 const host={walkthroughId:'w',data:{width:200,height:400,imported:{scope,width:200,height:400,annotations:[]}}} as unknown as SelectedMarkHost;
 expect(()=>copySelectedMarks([host])).not.toThrow();expect(hasSelectedMarkClipboard('w')).toBe(true);expect(hasSelectedMarkClipboard('other')).toBe(false);
});
it('preserves physical native point sizes between page dimensions',()=>{const next=translatePastedStroke({points:[{xPct:.1,yPct:.1},{xPct:.2,yPct:.2}],color:'#000',widthPx:2,opacity:1},200,400,400,200,10,20);expect(next.points).toEqual([{xPct:.075,yPct:.3},{xPct:.125,yPct:.5}]);});

import {buildTextMarkupStroke} from '../text-markup/text-markup-model';
import {UniformTextMarkupHighlights} from '../text-markup/uniform-text-markup-highlights';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {mapSourceAnnotation} from '@/lib/pdf-export/annotation-mapping';
it.each(['highlight','underline','squiggly','strikeout','redact','link'] as const)('moves authoritative %s quads across page dimensions for render/export',kind=>{
 const stroke=buildTextMarkupStroke({kind,text:"copied text",quads:[[{xPct:.1,yPct:.1},{xPct:.2,yPct:.1},{xPct:.1,yPct:.2},{xPct:.2,yPct:.2}]],...(kind==='link'?{url:'https://example.com'}:{}),...(kind==='highlight'?{overlapMode:'uniform' as const}:{})});
 const next=translatePastedStroke(stroke,200,400,400,200,10,20);expect(next.textMarkup?.quads[0]).toEqual([{xPct:.075,yPct:.3},{xPct:.125,yPct:.3},{xPct:.075,yPct:.5},{xPct:.125,yPct:.5}]);
 const exported=mapSourceAnnotation({id:'copy',kind:'pen',stroke:{...next,geometry:next.geometry!}});expect(JSON.stringify(exported)).toContain('0.075');expect(JSON.stringify(exported)).toContain('0.3');
 if(kind==='highlight'){const html=renderToStaticMarkup(createElement(UniformTextMarkupHighlights,{annotations:[{id:'copy',stroke:next}] as never,width:400,height:200}));expect(html).toContain('M 30 60 L 50 60 L 50 100 L 30 100');}
});

import {PDFDocument,PDFArray,PDFDict,PDFName,PDFNumber} from 'pdf-lib';
import {bakeAnnotationsIntoPdf} from '@/lib/pdf-export/bake-annotations';
it('writes copied authoritative markup quads into the destination PDF annotation',async()=>{
 const source=buildTextMarkupStroke({kind:'underline',text:'copy',quads:[[{xPct:.1,yPct:.1},{xPct:.2,yPct:.1},{xPct:.1,yPct:.2},{xPct:.2,yPct:.2}]]});const moved=translatePastedStroke(source,200,400,400,200,10,20);const mapped=mapSourceAnnotation({id:'copy',kind:'pen',stroke:{...moved,geometry:moved.geometry!}});
 const doc=await PDFDocument.create();doc.addPage([400,200]);const result=await bakeAnnotationsIntoPdf(await doc.save(),{1:mapped}) as Uint8Array;const reopened=await PDFDocument.load(result);const annots=reopened.getPage(0).node.lookup(PDFName.of('Annots')) as PDFArray;const annotation=reopened.context.lookup(annots.get(0)) as PDFDict;const quad=(annotation.lookup(PDFName.of('QuadPoints')) as PDFArray).asArray().map(v=>(v as PDFNumber).asNumber());expect(quad).toEqual([30,140,50,140,30,100,50,100]);
});
