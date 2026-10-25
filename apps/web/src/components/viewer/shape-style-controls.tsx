"use client";
import {useState} from 'react';
import {SurveyIcon} from './survey/SurveyIcon';
import type {StrokeToolStyle} from './stroke-layer/stroke-style-store';
import type {LineEnding,ShapeKind,ShapeStyle} from '@/lib/annotation-shape';
import {LINE_ENDINGS} from '@/lib/annotation-shape';
import AnnotationDropdown from './survey/components/AnnotationDropdown';
import {ARROWHEAD_MENU_ORDER,ARROWHEAD_SHORT_LABELS} from './survey/components/Callout/types';
import {buildArrowheadRenderSpec} from './survey/utils/lineRenderHelpers';
import {SurveyColorControl,type SurveyColorChangeMeta} from './survey/survey-color-control';
export function shapeStyleForKind(kind:ShapeKind,style:ShapeStyle|undefined):ShapeStyle {
 if(['rect','ellipse','polygon'].includes(kind))return {cloudIntensity:style?.cloudIntensity??2,fillColor:style?.fillColor??'none',fillOpacity:style?.fillOpacity??1};
 return {...(kind==='polyline'?{cloudIntensity:style?.cloudIntensity??2}:{}),arrowheadStyle:style?.arrowheadStyle??(kind==='arrow'?'solidTriangle':'none'),startArrowheadStyle:style?.startArrowheadStyle??'none'};
}
function EndPreview({value}:{value:string}){
 const spec=buildArrowheadRenderSpec(value,21,10,0,'currentColor',1.5);
 return <svg width={28} height={20} viewBox="0 0 28 20"><path d="M2 10H17" stroke="currentColor"/>{spec.polygon?<polygon {...spec.polygon}/>:spec.polyline?<polyline {...spec.polyline}/>:spec.circle?<circle {...spec.circle}/>:spec.line?<line {...spec.line}/>:null}</svg>;
}
export function ShapeHeadControl({style,onChange,compact=false}:{style:StrokeToolStyle;onChange:(patch:Partial<StrokeToolStyle>)=>void;compact?:boolean}){
 const [open,setOpen]=useState(false),head=style.shapeStyle?.arrowheadStyle??'none';
 const choices=ARROWHEAD_MENU_ORDER.includes(head)?ARROWHEAD_MENU_ORDER:[head,...ARROWHEAD_MENU_ORDER];
 const update=(value:ShapeStyle)=>onChange({shapeStyle:{...style.shapeStyle,...value}});
 return <><AnnotationDropdown label="Arrowhead" compact={compact} open={open} onOpenChange={setOpen} value={head} preview={<EndPreview value={head}/>} width="92px" contentWidth="160px" options={choices.map((value:string)=>({value,label:ARROWHEAD_SHORT_LABELS[value as keyof typeof ARROWHEAD_SHORT_LABELS]??value}))} renderOption={option=><><EndPreview value={String(option.value)}/><span>{option.label}</span></>} onSelect={value=>{if(LINE_ENDINGS.includes(value as LineEnding))update({arrowheadStyle:value as LineEnding,...(style.shapeStyle?.startArrowheadStyle&&style.shapeStyle.startArrowheadStyle!=='none'?{startArrowheadStyle:value as LineEnding}:{})});}}/></>;
}
export function ShapeColorControl({style,closed,onChange,quick}:{style:StrokeToolStyle;closed:boolean;quick:boolean;onChange:(patch:Partial<StrokeToolStyle>,meta?:SurveyColorChangeMeta)=>void}){
 const shapeStyle=style.shapeStyle??{};
 return <SurveyColorControl label={closed?'Border and fill color':'Color'} color={style.color} mixed={style.mixed?.color} opacity={style.opacity} quick={quick} above={!quick} onChange={(color,opacity,meta)=>onChange({color,opacity},meta)} paint={closed?{mixed:Boolean(style.mixed?.color||style.mixed?.fillColor||style.mixed?.opacity||style.mixed?.fillOpacity),border:style.color,fill:shapeStyle.fillColor==='none'?'transparent':shapeStyle.fillColor??'transparent',fillOpacity:shapeStyle.fillOpacity??1,onFillChange:(fillColor,fillOpacity,meta)=>onChange({shapeStyle:{...shapeStyle,fillColor:fillColor==='transparent'?'none':fillColor,fillOpacity}},meta)}:undefined}/>;
}

export function ShapeEndControl({style,onChange,compact=false}:{style:StrokeToolStyle;onChange:(patch:Partial<StrokeToolStyle>)=>void;compact?:boolean}){
 const [open,setOpen]=useState(false),head=style.shapeStyle?.arrowheadStyle??'solidTriangle';
 const value=head==='none'?'none':style.shapeStyle?.startArrowheadStyle&&style.shapeStyle.startArrowheadStyle!=='none'?'both':'end';
 const options=[{value:'end',label:'End',icon:'moveRight'},{value:'both',label:'Both',icon:'moveHorizontal'},{value:'none',label:'None',icon:'arrowEndsNone'}];
 const iconFor=(key:string)=>options.find(option=>option.value===key)?.icon??'moveRight';
 return <AnnotationDropdown label="Arrow ends" compact={compact} open={open} onOpenChange={setOpen} value={value} preview={<SurveyIcon name={iconFor(value)} size={15}/>} renderOption={option=><><span className="annotation-dropdown__sample"><SurveyIcon name={iconFor(String(option.value))} size={16}/></span><span>{option.label}</span></>} width="var(--chrome-field-w-ends)" contentWidth="var(--chrome-field-w-ends)" options={options} onSelect={next=>{const end=next==='none'?'none':head==='none'?'solidTriangle':head;onChange({shapeStyle:{...style.shapeStyle,arrowheadStyle:end,startArrowheadStyle:next==='both'?end:'none'}});}}/>;
}
export function CloudBumpControl({value=2,onChange}:{value?:number;onChange:(value:number)=>void}){
 return <label style={{display:'inline-flex',alignItems:'center',gap:'4px',color:'var(--text-3)',fontSize:'11px',fontFamily:'var(--font-ui)'}}>Bump<input type="text" inputMode="numeric" pattern="[0-9]*" className="no-spin-buttons" value={value} onChange={e=>{const raw=e.target.value;if(raw===''||/^\d+$/.test(raw))onChange(raw===''?1:Math.max(1,Math.min(20,parseInt(raw,10))));}} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} style={{width:'36px',height:'20px',padding:'4px 4px',background:'var(--surface-3)',color:'var(--text-2)',border:'1px solid transparent',borderRadius:'5px',fontSize:'12px',fontFamily:'var(--font-ui)',textAlign:'center'}} aria-label="Cloud bump size" data-draft-yields-keys="true"/></label>;
}
