import {PDFArray,PDFDict,PDFName,PDFNumber,PDFRawStream,type PDFDocument} from 'pdf-lib';
type Bounds={left:number;bottom:number;right:number;top:number};
type Matrix=[number,number,number,number,number,number];
function array(value:unknown,length:number,fallback?:number[]){
 if(!(value instanceof PDFArray)){if(fallback)return fallback;throw new Error('The appearance has no valid bounds.');}
 const result=value.asArray().map(n=>n instanceof PDFNumber?n.asNumber():NaN);
 if(result.length!==length||!result.every(Number.isFinite))throw new Error('The appearance has invalid coordinates.');
 return result;
}
function transformed(bounds:Bounds,m:number[]):Bounds{
 const points=[[bounds.left,bounds.bottom],[bounds.right,bounds.bottom],[bounds.left,bounds.top],[bounds.right,bounds.top]].map(([x,y])=>({x:m[0]!*x!+m[2]!*y!+m[4]!,y:m[1]!*x!+m[3]!*y!+m[5]!}));
 return {left:Math.min(...points.map(p=>p.x)),bottom:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),top:Math.max(...points.map(p=>p.y))};
}
export function appearanceBounds(appearance:PDFRawStream):Bounds{
 const [left,bottom,right,top]=array(appearance.dict.lookup(PDFName.of('BBox')),4);
 return transformed({left:left!,bottom:bottom!,right:right!,top:top!},array(appearance.dict.lookup(PDFName.of('Matrix')),6,[1,0,0,1,0,0]));
}
/** Fit against the original logical frame, never against newly grown paint.
 * The child retains its Matrix/resources. The outer form owns only placement.
 */
export function frameImportedAppearance(doc:PDFDocument,original:PDFRawStream,edited:PDFRawStream,width:number,height:number,rotation=0,referenceBounds?:Bounds){
 const reference=referenceBounds??appearanceBounds(original),paint=appearanceBounds(edited);
 const sx=width/(reference.right-reference.left),sy=height/(reference.top-reference.bottom);
 if(![sx,sy,width,height].every(n=>Number.isFinite(n)&&n>0))throw new Error('The appearance cannot fit its saved frame.');
 // PDF y grows upward; CSS positive rotation grows clockwise.
 const a=-rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=width/2,cy=height/2;
 const tx=-reference.left*sx,ty=-reference.bottom*sy;
 const matrix:Matrix=[c*sx,s*sx,-s*sy,c*sy,c*tx-s*ty+cx-c*cx+s*cy,s*tx+c*ty+cy-s*cx-c*cy];
 const fit:Matrix=[sx,0,0,sy,tx,ty],fitted=transformed(paint,fit);
 // Symmetric outer bounds keep /Rect's midpoint at the logical rotation pivot.
 const halfWidth=Math.max(cx-fitted.left,fitted.right-cx),halfHeight=Math.max(cy-fitted.bottom,fitted.top-cy);
 const upright={left:cx-halfWidth,bottom:cy-halfHeight,right:cx+halfWidth,top:cy+halfHeight};
 const turn:Matrix=[c,s,-s,c,cx-c*cx+s*cy,cy-s*cx-c*cy];
 const outer=transformed(upright,turn),bounds={left:outer.left,bottom:outer.bottom,width:outer.right-outer.left,height:outer.top-outer.bottom};
 const appearance=doc.context.flateStream(`q ${fit.join(' ')} cm /Content Do Q`,{Type:'XObject',Subtype:'Form',BBox:[upright.left,upright.bottom,upright.right,upright.top],Matrix:turn,WalkthruTextFrame:1,Resources:{XObject:{Content:doc.context.register(edited)}}});
 return {appearance,bounds,matrix,logicalBounds:{left:0,bottom:0,right:width,top:height},insets:[-upright.left,-upright.bottom,upright.right-width,upright.top-height],paintBounds:{left:upright.left/width,top:(height-upright.top)/height,width:(upright.right-upright.left)/width,height:(upright.top-upright.bottom)/height}};
}

export function readImportedTextFrame(annotation:PDFDict){
 const ap=annotation.lookup(PDFName.of('AP')),normal=ap instanceof PDFDict?ap.lookup(PDFName.of('N')):null;
 if(!(normal instanceof PDFRawStream)||(normal.dict.lookup(PDFName.of('WalkthruTextFrame')) as PDFNumber|undefined)?.asNumber?.()!==1)return undefined;
 try{
  const bbox=array(normal.dict.lookup(PDFName.of('BBox')),4),matrix=array(normal.dict.lookup(PDFName.of('Matrix')),6,[1,0,0,1,0,0]),insets=array(annotation.lookup(PDFName.of('RD')),4);
  if(insets.some(n=>n<0))return undefined;
  const reference={left:bbox[0]!+insets[0]!,bottom:bbox[1]!+insets[1]!,right:bbox[2]!-insets[2]!,top:bbox[3]!-insets[3]!};
  if(reference.right<=reference.left||reference.top<=reference.bottom)return undefined;
  return {bbox,matrix,insets,reference};
 }catch{return undefined;}
}
/** A new frame's angle is applied by its host; its nested original graph stays intact. */
export function uprightImportedTextAppearance(doc:PDFDocument,normal:PDFRawStream,framed:boolean){
 if(!framed)return normal;
 const dict=normal.dict.clone(doc.context);dict.set(PDFName.of('Matrix'),doc.context.obj([1,0,0,1,0,0]));
 return PDFRawStream.of(dict,normal.contents);
}
