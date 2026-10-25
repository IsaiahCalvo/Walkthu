import type {PdfImportedAnnotation} from './pdf-imported-annotations';
import {rotatedImportedAnnotationCorners} from './pdf-imported-annotation-overlay-model';
import {snappedSelectionMove} from './selection/selection-move-snapping';
import type {SnapBox} from './survey/view-options/utils/snapGuides';

export function importedAnnotationSnapBox(annotation:PdfImportedAnnotation):SnapBox {
 const corners=rotatedImportedAnnotationCorners(annotation);
 const left=Math.min(...corners.map(p=>p.x)),top=Math.min(...corners.map(p=>p.y));
 return {left,top,width:Math.max(...corners.map(p=>p.x))-left,height:Math.max(...corners.map(p=>p.y))-top};
}
export function isSnappableImportedAnnotation(annotation:PdfImportedAnnotation) {
 return !annotation.hidden && !['ink','highlight','underline','squiggly','strikeout'].includes(annotation.subtype.toLowerCase());
}
export function moveImportedSelection({annotations,targets,dx,dy,width,height,inverseScale,event}:{annotations:PdfImportedAnnotation[];targets:SnapBox[];dx:number;dy:number;width:number;height:number;inverseScale:number;event:{altKey?:boolean;shiftKey?:boolean}}) {
 const snap=annotations.length>1||annotations.some(isSnappableImportedAnnotation);
 const moved=snappedSelectionMove({boxes:annotations.map(importedAnnotationSnapBox),targets:snap?targets:[],dx,dy,width,height,inverseScale,event});
 return {...moved,annotations:annotations.map(annotation=>({...annotation,left:annotation.left+moved.dx,top:annotation.top+moved.dy}))};
}
