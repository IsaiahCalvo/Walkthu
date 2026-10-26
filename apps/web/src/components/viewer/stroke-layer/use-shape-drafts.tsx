"use client";
import "./measure-controls.css";
import {useState,useRef,useEffect,useEffectEvent,type PointerEvent} from 'react';
import type {AnnotationRecord} from '@/lib/walkthroughs';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import type {StrokePoint} from './stroke-path';
import type {LiveStroke} from './stroke-layer-model';
import type {StrokeToolStyle} from './stroke-style-store';
import type {SavedStrokeMutation} from './use-stroke-annotation-actions';
import type {MeasureScale} from '@/lib/annotation-shape';
import {addWalkthroughEventListener,dispatchWalkthroughEvent} from '@/lib/walkthrough-events';
import {useTextMarkupNavigation} from '../text-markup/text-markup-navigation';
import {isMeasureTool} from '../measure-tool-dock';
import {shapeStyleForKind} from '../shape-style-controls';
import {shapeDraftStroke,polyShapeStroke} from './shape-geometry';
import {pageScaleStroke,measurementLabel} from './shape-measurement';
import {ShapeStrokeView} from './shape-render';
import {createPolyDraft,addPolyDraftPoint,updatePolyDraftPreview,isPointNearPolyDraftFirstPoint,resolvePolyDraftFinish,canFinishPolyDraft,type PolyDraft} from '../survey/utils/polyDraft';
import {draftOwnsKeyboard,yieldsDraftKeys} from '../survey/utils/draftKeyboardTarget';
import MeasureScaleDialog from '../survey/components/MeasureScaleDialog';
type Props={walkthroughId?:string;floorId:string;pageIndex:number;pageKey:string;activeTool:string;canMutate:boolean;width:number;height:number;inverseScale:number;style:StrokeToolStyle;annotations:AnnotationRecord[];snap?:(anchor:StrokePoint|null,point:StrokePoint,event:PointerEvent<SVGSVGElement>)=>StrokePoint;point:(e:PointerEvent<SVGSVGElement>)=>StrokePoint|null;create:(stroke:LiveStroke)=>void;mutate:(changes:SavedStrokeMutation[])=>void|Promise<void>};
export function useShapeDrafts(p:Props){
 const {entries}=useTextMarkupNavigation();
 const documentPages=entries.filter(entry=>entry.floorId===p.floorId);
 const displayNumber=documentPages.findIndex(entry=>entry.pageIndex===p.pageIndex)+1;
 const [poly,setPoly]=useState<PolyDraft|null>(null),polyRef=useRef<PolyDraft|null>(null);
 const [line,setLine]=useState<{start:StrokePoint;end:StrokePoint;pointerId:number;constrain?:boolean}|null>(null),lineRef=useRef<typeof line>(null);
 const [dialog,setDialog]=useState<{lengthPt?:number}|null>(null),[calibrate,setCalibrate]=useState(false),[error,setError]=useState('');
 const scale=p.annotations.find(a=>a.stroke.pageScale)?.stroke.pageScale??[...p.annotations].reverse().map(a=>a.stroke.measure?.scale).find(Boolean) as MeasureScale|undefined;
 useEffect(()=>{
  if(!p.walkthroughId||!p.canMutate)return;
  dispatchWalkthroughEvent('walkthrough.measure.scale.state.changed',{walkthroughId:p.walkthroughId,floorId:p.floorId,pageIndex:p.pageIndex,open:!!dialog,calibrating:calibrate});
  return()=>{dispatchWalkthroughEvent('walkthrough.measure.scale.state.changed',{walkthroughId:p.walkthroughId!,floorId:p.floorId,pageIndex:p.pageIndex,open:false,calibrating:false});};
 },[p.walkthroughId,p.floorId,p.pageIndex,p.canMutate,dialog,calibrate]);
 const polyKind=p.activeTool==='shape-polyline'?'polyline':'polygon';
 const isPoly=p.activeTool==='shape-polygon'||p.activeTool==='shape-polyline'||p.activeTool==='measure-area';
 const isLength=p.activeTool==='measure-length'||calibrate;
 const active=isPoly||isLength;
 const putPoly=(next:PolyDraft|null)=>{polyRef.current=next;setPoly(next);};
 const putLine=(next:typeof line)=>{lineRef.current=next;setLine(next);};
 const create=(stroke:AnnotationStroke)=>p.create({pageKey:p.pageKey,floorId:p.floorId,pageIndex:p.pageIndex,kind:'pen',points:stroke.points,pointerId:-1,shapeStroke:stroke});
 const finish=(action:'finish'|'close'='finish')=>{
  const draft=polyRef.current;if(!draft||!p.canMutate)return false;
  const result=resolvePolyDraftFinish(draft,action);if(!result.ok)return false;
  const stroke=polyShapeStroke({kind:result.finalType,points:result.points.map(q=>({xPct:q.x/p.width,yPct:q.y/p.height})),...p.style,shapeStyle:shapeStyleForKind(result.finalType,p.style.shapeStyle)});
  if(!stroke){setError('Place at least three distinct corners with an area.');return false;}
  if(p.activeTool==='measure-area')stroke.measure={kind:'area',...(scale?{scale}:{})};
  putPoly(null);setError('');create(stroke);return true;
 };
 const cancel=()=>{putPoly(null);putLine(null);setCalibrate(false);setDialog(null);setError('');};
 const key=useEffectEvent((event:KeyboardEvent)=>{
  if(event.defaultPrevented||!p.canMutate||(!polyRef.current&&!lineRef.current&&!calibrate&&!dialog))return;
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  const target=event.target,yields=yieldsDraftKeys(target);
  if(!draftOwnsKeyboard(target))return;
  // Radix menus own their keys; only source numeric controls opt into draft completion.
  if(!yields&&target instanceof Element&&target.closest('[data-annotation-dropdown-popover],[role="listbox"],[role="menu"],[role="dialog"],[aria-expanded="true"][aria-haspopup],select,[contenteditable="true"]'))return;
  if(yields&&target instanceof HTMLElement)target.blur();
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();cancel();}
  else if(event.key==='Enter'&&polyRef.current){event.preventDefault();event.stopPropagation();finish();}
 });
 useEffect(()=>{window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);},[]);
 const reset=useEffectEvent(cancel);
 useEffect(()=>{let current=true;queueMicrotask(()=>{if(current)reset();});return()=>{current=false;};},[p.activeTool,p.canMutate]);
 const openScale=useEffectEvent(()=>{putPoly(null);putLine(null);setCalibrate(false);setDialog({});});
 useEffect(()=>{
  if(!p.canMutate)return;
  return addWalkthroughEventListener('walkthrough.measure.scale.requested',({detail})=>{if(detail.walkthroughId===p.walkthroughId&&detail.floorId===p.floorId&&detail.pageIndex===p.pageIndex){openScale();}});
 },[p.canMutate,p.walkthroughId,p.floorId,p.pageIndex]);
 function down(event:PointerEvent<SVGSVGElement>){
  if(!active||!p.canMutate||event.button!==0||dialog)return false;
  let point=p.point(event);if(!point)return true;
  const anchor=polyRef.current?.points.at(-1);point=p.snap?.(anchor?{xPct:anchor.x/p.width,yPct:anchor.y/p.height}:null,point,event)??point;
  event.preventDefault();event.stopPropagation();
  if(isPoly&&!calibrate){const q={x:point.xPct*p.width,y:point.yPct*p.height},draft=polyRef.current;
   if(draft&&isPointNearPolyDraftFirstPoint(q,draft,(event.pointerType==='touch'?24:14)*p.inverseScale)){finish('close');return true;}
   // The second press of a double click finishes at the latest vertex.
   if(event.detail>=2&&draft){finish();return true;}
   putPoly(draft?addPolyDraftPoint(draft,q,{shiftKey:event.shiftKey}):createPolyDraft(polyKind,q));
  }else{event.currentTarget.setPointerCapture?.(event.pointerId);putLine({start:point,end:point,pointerId:event.pointerId,constrain:event.shiftKey});}
  return true;
 }
 function move(event:PointerEvent<SVGSVGElement>){
  let point=p.point(event);if(!point)return false;
  const anchor=polyRef.current?.points.at(-1),start=lineRef.current?.start;point=p.snap?.(anchor?{xPct:anchor.x/p.width,yPct:anchor.y/p.height}:start??null,point,event)??point;
  if(polyRef.current){putPoly(updatePolyDraftPreview(polyRef.current,{x:point.xPct*p.width,y:point.yPct*p.height},{shiftKey:event.shiftKey,snapRadius:14*p.inverseScale}));return true;}
  if(lineRef.current&&lineRef.current.pointerId===event.pointerId){putLine({...lineRef.current,end:point,constrain:event.shiftKey});return true;}return false;
 }
 const lineStroke=(draft:NonNullable<typeof line>,shift=false)=>shapeDraftStroke({tool:'shape-line',start:draft.start,end:draft.end,constrain:shift||!!draft.constrain,pageWidth:p.width,pageHeight:p.height,...p.style,lineStyle:p.style.lineStyle==='cloud'?'solid':p.style.lineStyle,shapeStyle:shapeStyleForKind('line',p.style.shapeStyle)});
 function up(event:PointerEvent<SVGSVGElement>){
  if(!p.canMutate){cancel();return false;}
  const draft=lineRef.current;if(!draft||draft.pointerId!==event.pointerId)return Boolean(polyRef.current);
  event.preventDefault();event.stopPropagation();event.currentTarget.releasePointerCapture?.(event.pointerId);
  const end=p.point(event)??draft.end;const stroke=lineStroke({...draft,end:p.snap?.(draft.start,end,event)??end,constrain:event.shiftKey},event.shiftKey);putLine(null);
  if(!stroke)return true;
  stroke.measure={kind:'length',...(scale?{scale}:{})};
  if(calibrate){const label=measurementLabel(stroke,p.width,p.height);setCalibrate(false);if(label&&label.value>0)setDialog({lengthPt:label.value});}
  else create(stroke);return true;
 }
 const apply=async(next:MeasureScale)=>{
  if(!p.canMutate)return;
  const record=p.annotations.find(a=>a.stroke.pageScale);
  if(record)await p.mutate([{annotation:record,stroke:{...record.stroke,pageScale:next}}]);
  else create(pageScaleStroke(next));
  setDialog(null);
 };
 const preview=poly?polyShapeStroke({kind:poly.tool,points:[...poly.points,poly.preview].map(q=>({xPct:q.x/p.width,yPct:q.y/p.height})),...p.style,shapeStyle:shapeStyleForKind(poly.tool,p.style.shapeStyle)}):line?lineStroke(line):null;
 if(preview&&isMeasureTool(p.activeTool))preview.measure={kind:p.activeTool==='measure-area'?'area':'length',...(scale?{scale}:{})};
 const finishPoint=poly?.points.at(-1);
 return {active,down,move,up,cancel,finish,dialog:dialog&&p.canMutate?<MeasureScaleDialog pageNumber={displayNumber||p.pageIndex+1} lengthPt={dialog.lengthPt} currentScale={scale??null} onApply={next=>{void apply(next);}} onCalibrate={()=>{setDialog(null);setCalibrate(true);}} onCancel={cancel}/>:null,error,
 preview:<g data-poly-draft={poly?.tool} data-measure-calibrating={calibrate||undefined}>
  {preview?<ShapeStrokeView stroke={preview} width={p.width} height={p.height} inverseScale={p.inverseScale}/>:poly?<polyline points={[...poly.points,poly.preview].map(q=>`${q.x},${q.y}`).join(' ')} stroke={p.style.color} strokeWidth={p.style.widthPx} fill="none"/>:null}
  {poly?.points.map((q,i)=><circle key={i} cx={q.x} cy={q.y} r={3*p.inverseScale} fill={p.style.color} pointerEvents="none"/>)}
  {poly&&finishPoint&&canFinishPolyDraft(poly)?<g role="button" aria-label="Finish shape" onPointerDown={e=>{e.preventDefault();e.stopPropagation();finish();}} style={{cursor:'pointer'}}><circle cx={finishPoint.x} cy={finishPoint.y} r={20*p.inverseScale} fill="transparent"/><circle cx={finishPoint.x} cy={finishPoint.y} r={9.5*p.inverseScale} fill="var(--accent)"/><path d={`M ${finishPoint.x-4*p.inverseScale} ${finishPoint.y} l ${3*p.inverseScale} ${3*p.inverseScale} l ${5*p.inverseScale} ${-6*p.inverseScale}`} fill="none" stroke="white" strokeWidth={1.5*p.inverseScale}/></g>:null}
 </g>};
}
