import {expect,it} from 'vitest';
import {editablePoly,strokeWithPolyPoints} from './poly-edit-model';
import {insertPolyVertex,removePolyVertex} from '../survey/utils/polyVertices';
import {movePolyVertexPoints} from '../survey/utils/polyDraft';
import {polyShapeStroke} from './shape-geometry';
const polygon=polyShapeStroke({kind:'polygon',points:[{xPct:.2,yPct:.2},{xPct:.8,yPct:.3},{xPct:.7,yPct:.8},{xPct:.3,yPct:.7}],color:'#123456',widthPx:3,opacity:.6,shapeStyle:{fillColor:'#abcdef',fillOpacity:.4}})!;
it('moves one rotated polygon corner and leaves all other world points fixed',()=>{
 const obj=editablePoly(polygon,1000,800)!;
 const next=strokeWithPolyPoints({...polygon,order:4096,locked:false},movePolyVertexPoints(obj.points,0,{x:100,y:200}),1000,800)!;
 expect(next.points[0]).toEqual({xPct:.1,yPct:.25});
 expect(next.points.slice(1,4)).toEqual(polygon.points.slice(1,4));
 expect(next.points.at(-1)).toEqual(next.points[0]);
 expect(next.shape).toEqual(polygon.shape);expect(next.order).toBe(4096);expect(next.opacity).toBe(.6);
});
it('inserts on the closing edge once and deletes only the chosen corner',()=>{
 const obj=editablePoly(polygon,1000,800)!;
 const inserted=insertPolyVertex(obj,3,.5)!;
 expect(inserted.points).toHaveLength(5);
 const next=strokeWithPolyPoints(polygon,inserted.points,1000,800)!;
 expect(next.points).toHaveLength(6);
 expect(editablePoly(next,1000,800)!.points).toEqual(inserted.points);
 expect(removePolyVertex(inserted,4)!.points).toEqual(obj.points);
});
it('keeps the minimum point count and does not close an open polyline',()=>{
 const polyline=polyShapeStroke({kind:'polyline',points:[{xPct:.2,yPct:.2},{xPct:.8,yPct:.8}],color:'#000000',widthPx:2})!;
 const obj=editablePoly(polyline,1000,800)!;
 expect(removePolyVertex(obj,0)).toBeNull();
 expect(strokeWithPolyPoints(polyline,insertPolyVertex(obj,0,.5)!.points,1000,800)!.points).toHaveLength(3);
 const triangle=removePolyVertex(editablePoly(polygon,1000,800)!,3)!;
 expect(removePolyVertex(triangle,0)).toBeNull();
});
