import {createElement,useId} from 'react';
import type {AnnotationStroke} from '@/app/actions/annotation-actions';
import {cloudCommandsToPathData} from '../survey/utils/pdfAnnotationAppearance';
import {shapePaintModel} from './shape-render-model';
import {measurementLabel,layoutMeasureLabel} from './shape-measurement';
export function ShapeStrokeView({stroke,width,height,inverseScale=1}:{stroke:AnnotationStroke;width:number;height:number;inverseScale?:number}) {
 const maskId=`shape-fill-${useId().replace(/:/g,'')}`;
 const model=shapePaintModel(stroke,width,height);
 if(!model)return null;
 const cloud=model.cloud;
 const fillPath=cloud?.fill?cloudCommandsToPathData(cloud.fill):model.path;
 const outlinePath=cloud?cloudCommandsToPathData(cloud.outline):model.path;
 const label=measurementLabel(stroke,width,height),layout=layoutMeasureLabel(label,inverseScale);
 return <g pointerEvents="none">
  {cloud&&model.fill?<defs><mask id={maskId} maskUnits="userSpaceOnUse" x={-1000} y={-1000} width={width+2000} height={height+2000}><path d={fillPath} fill="white"/><path d={outlinePath} fill="none" stroke="black" strokeWidth={stroke.widthPx} strokeLinecap="round" strokeLinejoin="round"/></mask></defs>:null}
  {model.fill?<path d={fillPath} fill={model.fill} fillOpacity={model.fillOpacity} mask={cloud?`url(#${maskId})`:undefined}/>:null}
  {(cloud?cloud.outlineRuns.map(cloudCommandsToPathData):[model.path,...model.legacyPaths]).map((d,i)=><path key={i} d={d} fill="none" stroke={stroke.color} strokeOpacity={stroke.opacity} strokeWidth={stroke.widthPx} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={stroke.lineStyle==='dashed'?`${stroke.widthPx*4} ${stroke.widthPx*2.5}`:stroke.lineStyle==='dotted'?`0 ${stroke.widthPx*2.2}`:undefined}/>)}
  <g opacity={stroke.opacity}>{model.heads.map((head,i)=>{const kind=head.polygon?'polygon':head.polyline?'polyline':head.circle?'circle':head.line?'line':null;return kind?createElement(kind,{...head[kind],key:i}):null;})}</g>
  {label&&layout?<g data-measure-kind={label.kind} transform={`translate(${layout.cx} ${layout.cy}) rotate(${layout.angle})`}><rect x={-layout.width/2} y={-layout.height/2} width={layout.width} height={layout.height} rx={layout.radius} fill="white" stroke={stroke.color} strokeWidth={inverseScale}/><text textAnchor="middle" dominantBaseline="central" fontFamily="Arial,sans-serif" fontSize={layout.fontSize} fill={stroke.color}>{label.text}</text></g>:null}
 </g>;
}
