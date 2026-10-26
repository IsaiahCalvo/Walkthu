import {describe,it,expect} from 'vitest';
import {shapeDraftStroke,polyShapeStroke} from './shape-geometry';
import {normalizeAnnotationStroke} from '@/lib/annotation-mutation';
import {measurementLabel,pageScaleStroke} from './shape-measurement';
const points=[{xPct:.1,yPct:.1},{xPct:.5,yPct:.1},{xPct:.5,yPct:.5}];
describe('Survey shape metadata and measured page coordinates',()=>{
 it('persists closed polygon fill, independent alpha and cloud style',()=>{
  const stroke=polyShapeStroke({kind:'polygon',points,color:'#123456',widthPx:3,opacity:.4,lineStyle:'cloud',shapeStyle:{fillColor:'#fedcba',fillOpacity:.7}});
  expect(stroke?.shape).toEqual({kind:'polygon',fillColor:'#fedcba',fillOpacity:.7});
  expect(stroke?.points.at(-1)).toEqual(points[0]);
  expect(normalizeAnnotationStroke(JSON.parse(JSON.stringify(stroke)))).toMatchObject({ok:true,value:{lineStyle:'cloud',opacity:.4,shape:{fillOpacity:.7}}});
 });
 it('retains open polylines and rejects filled ones and zero-area polygons',()=>{
  expect(polyShapeStroke({kind:'polyline',points,color:'#123456',widthPx:3})?.points).toEqual(points);
  expect(polyShapeStroke({kind:'polygon',points:[points[0],points[1],{xPct:.7,yPct:.1}],color:'#123456',widthPx:3})).toBeNull();
 });
 it('measures in PDF points, not 96dpi host pixels or display zoom',()=>{
  const stroke=shapeDraftStroke({tool:'shape-line',start:{xPct:.1,yPct:.1},end:{xPct:.6,yPct:.1},constrain:false,pageWidth:960,pageHeight:1200,color:'#123456',widthPx:2})!;
  stroke.measure={kind:'length',scale:{ptPerUnit:18,unit:'ft',label:'1/4" = 1\''}};
  expect(measurementLabel(stroke,960,1200)?.text).toBe('20\' 0"');
 });
 it('stores empty-page scale without fake measured geometry and rejects unknown units',()=>{
  const scale=pageScaleStroke({ptPerUnit:18,unit:'ft',label:'1/4" = 1\''});
  expect(normalizeAnnotationStroke(scale)).toMatchObject({ok:true,value:{pageScale:{ptPerUnit:18}}});
  expect(normalizeAnnotationStroke({...scale,pageScale:{...scale.pageScale,unit:'bogus'}}).ok).toBe(false);
 });
});

import {shapePaintModel} from './shape-render-model';
it('rotates cloud crowns with an ellipse instead of rebuilding an upright ellipse from its world bounds',()=>{
 const s=shapeDraftStroke({tool:'shape-ellipse',start:{xPct:.25,yPct:.4},end:{xPct:.75,yPct:.6},constrain:false,pageWidth:1000,pageHeight:1000,color:'#000000',widthPx:2,lineStyle:'cloud'})!;
 const a=shapePaintModel(s,1000,1000)!.cloud!;
 const rotate=(p:{xPct:number;yPct:number})=>({xPct:.5-(p.yPct-.5),yPct:.5+(p.xPct-.5)});
 const points=s.points.map(rotate);const b=shapePaintModel({...s,points,geometry:{type:'centerline',segments:[points]}},1000,1000)!.cloud!;
 expect(b.outline.length).toBe(a.outline.length);
 const firstA=a.outline[0]!,firstB=b.outline[0]!;
 expect(firstB[1]).toBeCloseTo(1000-(firstA[2] as number),3);expect(firstB[2]).toBeCloseTo(firstA[1] as number,3);
});

it('keeps a Survey through-point and renders its quadratic curve',()=>{
 const stroke=shapeDraftStroke({tool:'shape-line',start:{xPct:.2,yPct:.2},end:{xPct:.8,yPct:.2},constrain:false,pageWidth:1000,pageHeight:800,color:'#000000',widthPx:2})!;
 const curved={...stroke,shape:{...stroke.shape!,midpoint:{xPct:.5,yPct:.5}}};
 expect(normalizeAnnotationStroke(curved)).toMatchObject({ok:true,value:{shape:{midpoint:{xPct:.5,yPct:.5}}}});
 expect(shapePaintModel(curved,1000,800)?.path).toContain('Q');
});
