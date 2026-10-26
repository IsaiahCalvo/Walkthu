import {describe,it,expect} from 'vitest';
import {PDFDocument,PDFArray,PDFDict,PDFName,PDFRawStream,decodePDFRawStream,degrees} from 'pdf-lib';
import {polyShapeStroke,shapeDraftStroke} from '@/components/viewer/stroke-layer/shape-geometry';
import {pageScaleStroke} from '@/components/viewer/stroke-layer/shape-measurement';
import {normalizeAnnotationStroke} from '../annotation-mutation';
import {assembleFloorExportAnnotations} from './assemble-floor-export';
import {mapSourceAnnotations} from './annotation-mapping';
import {bakeAnnotationsIntoPdf} from './bake-annotations';
import {readAnnotationsFromBytes} from './pdf-read-back.test-helper';
describe('source cloud, fill, endings and measured native PDF export',()=>{
 it('writes exact cloud cubics, separate alpha, physical labels and native line endings on rotated pages',async()=>{
  const doc=await PDFDocument.create();doc.addPage([720,900]).setRotation(degrees(90));
  const polygon=polyShapeStroke({kind:'polygon',points:[{xPct:.2,yPct:.2},{xPct:.7,yPct:.2},{xPct:.7,yPct:.7}],color:'#123456',widthPx:3,opacity:.4,lineStyle:'cloud',shapeStyle:{fillColor:'#fedcba',fillOpacity:.7,cloudIntensity:8}})!;
  const line=shapeDraftStroke({tool:'shape-line',start:{xPct:.1,yPct:.1},end:{xPct:.5,yPct:.1},constrain:false,pageWidth:1200,pageHeight:960,color:'#123456',widthPx:2,shapeStyle:{startArrowheadStyle:'openCircle',arrowheadStyle:'openCircle'}})!;
  line.measure={kind:'length',scale:{ptPerUnit:18,unit:'ft',label:'1/4" = 1\''}};
  const sources=[polygon,line,pageScaleStroke({...line.measure.scale!,ptPerUnit:36})].map((stroke,i)=>({id:`shape-${i}`,kind:'pen' as const,stroke:(normalizeAnnotationStroke(stroke) as {ok:true;value:import('../annotation-mutation').CanonicalAnnotationStroke}).value}));
  const mapped=assembleFloorExportAnnotations(sources.map(source=>({...source,walkthroughId:'w',floorId:'f',pageIndex:0,revision:1})),'f')[1]!;expect(mapped).toHaveLength(2);expect(mapSourceAnnotations(sources)).toEqual(mapped);
  const bytes=await bakeAnnotationsIntoPdf(await doc.save(),{1:mapped}) as Uint8Array;
  const read=await readAnnotationsFromBytes(bytes);expect(read).toHaveLength(2);
  expect(read[0]).toMatchObject({subtype:'Polygon',ca:.4,interiorColor:[254/255,220/255,186/255],hasNormalAppearance:true});
  expect(read[1]).toMatchObject({subtype:'Line',lineEndings:['Circle','Circle'],hasNormalAppearance:true});
  const out=await PDFDocument.load(bytes),refs=out.getPage(0).node.lookup(PDFName.of('Annots'),PDFArray);
  const dict=out.context.lookup(refs.get(0),PDFDict),ap=dict.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N')) as PDFRawStream;
  const commands=new TextDecoder().decode(decodePDFRawStream(ap).decode());
  expect(dict.lookup(PDFName.of('BE'),PDFDict).get(PDFName.of('I'))?.toString()).toBe('8');
  expect(commands).toContain(' c\n');expect(commands).toContain('W* n');
  const states=ap.dict.lookup(PDFName.of('Resources'),PDFDict).lookup(PDFName.of('ExtGState'),PDFDict);
  expect(states.lookup(PDFName.of('Border'),PDFDict).get(PDFName.of('CA'))?.toString()).toBe('0.4');
  expect(states.lookup(PDFName.of('Fill'),PDFDict).get(PDFName.of('ca'))?.toString()).toBe('0.7');
  const lineDict=out.context.lookup(refs.get(1),PDFDict);
  expect(lineDict.get(PDFName.of('Contents'))?.toString()).toContain('10\' 0"');
  expect(lineDict.lookup(PDFName.of('Measure'),PDFDict).get(PDFName.of('Subtype'))?.toString()).toBe('/RL');
 });
});

it.each([false,true])('exports a cloud text border and its separate fill/line alpha (callout %s)',async(callout)=>{
 const doc=await PDFDocument.create();doc.addPage([720,900]).setRotation(degrees(90));
 const corners=[{xPct:.3,yPct:.3},{xPct:.6,yPct:.3},{xPct:.6,yPct:.5},{xPct:.3,yPct:.5}];
 const bytes=await bakeAnnotationsIntoPdf(await doc.save(),{1:[{type:'text',id:'cloud-text',leftPct:.3,topPct:.3,widthPct:.3,heightPct:.2,corners,callout,leader:callout?[{xPct:.3,yPct:.4},{xPct:.2,yPct:.4},{xPct:.1,yPct:.2}]:undefined,value:'Cloud note',fontSizePx:16,color:'#123456',opacity:1,lineStyle:'cloud',format:{cloudIntensity:12,borderWidth:3,borderOpacity:.3,fillColor:'#abcdef',fillOpacity:.6}}]}) as Uint8Array;
 const out=await PDFDocument.load(bytes),refs=out.getPage(0).node.lookup(PDFName.of('Annots'),PDFArray),dict=out.context.lookup(refs.get(0),PDFDict);
 expect(dict.get(PDFName.of('Subtype'))?.toString()).toBe('/FreeText');expect(dict.lookup(PDFName.of('BE'),PDFDict).get(PDFName.of('I'))?.toString()).toBe('12');
 const ap=dict.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N')) as PDFRawStream,commands=new TextDecoder().decode(decodePDFRawStream(ap).decode());
 expect(commands).toContain(' c\n');expect(commands).toContain('W* n');expect(commands).toContain('Tj');
 const states=ap.dict.lookup(PDFName.of('Resources'),PDFDict).lookup(PDFName.of('ExtGState'),PDFDict);expect(states.lookup(PDFName.of('Border'),PDFDict).get(PDFName.of('CA'))?.toString()).toBe('0.3');expect(states.lookup(PDFName.of('Fill'),PDFDict).get(PDFName.of('ca'))?.toString()).toBe('0.6');
});

it('exports a bent line as an exact cubic appearance and keeps its endpoints',async()=>{
 const doc=await PDFDocument.create();doc.addPage([750,600]);
 const points=[{xPct:.2,yPct:.2},{xPct:.8,yPct:.2}];
 const stroke={points,geometry:{type:'centerline' as const,segments:[points]},color:'#123456',opacity:1,widthPx:2,shape:{kind:'line' as const,midpoint:{xPct:.5,yPct:.5}}};
 const bytes=await bakeAnnotationsIntoPdf(await doc.save(),{1:[{type:'shape',id:'curve',stroke}]}) as Uint8Array;
 const out=await PDFDocument.load(bytes),refs=out.getPage(0).node.lookup(PDFName.of('Annots'),PDFArray),dict=out.context.lookup(refs.get(0),PDFDict);
 const ap=dict.lookup(PDFName.of('AP'),PDFDict).lookup(PDFName.of('N')) as PDFRawStream;
 const commands=new TextDecoder().decode(decodePDFRawStream(ap).decode());
 expect(commands).toContain(' c\n');expect(commands).not.toContain('NaN');
 expect(dict.lookup(PDFName.of('L'),PDFArray).asArray().map(n=>Number(n.toString()))).toEqual([150,480,600,480]);
});
