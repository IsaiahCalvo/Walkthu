'use client';
import {useSelectedMarkHosts} from '../selection/selected-mark-host';
import {selectedTextMarkupTarget,importedMarkupMembers} from './selected-text-markup-target';
import {useState,useRef,useContext} from 'react';
import {createPortal} from 'react-dom';
import {TextMarkupActionRowContext} from '../survey/toolbar-chrome';
import './text-markup-toolbar.css';
import '../survey/survey-dropdown-controls.css';
import TextSelectionActionBar from '../survey/components/TextSelectionActionBar';
import TextSelectionQuickMenu from '../survey/components/TextSelectionQuickMenu';
import CompactColorPicker from '../survey/components/CompactColorPicker';
import {TextMarkupColorPopover} from './text-markup-color-popover';
import AnnotationDropdown from '../survey/components/AnnotationDropdown';
import {QuickColourDots} from '../survey/components/QuickStyleControls';
import {copyTextSelection} from '../survey/utils/textSelectionQuickMenu';
import {safeTextMarkupUrl,type TextMarkupKind} from '@/lib/annotation-text-markup';
import {useViewerActiveState} from '../viewer-active-state';
import {selectionMatchesRecord,textMarkupStore,useTextMarkupState} from './text-markup-store';
import {documentLinkPages,savedLinkTarget,useTextMarkupNavigation} from './text-markup-navigation';
// These state samples are copied from Survey AppShell's BLEND_MODE_SAMPLES.
function BlendSample({solid,size=14}:{solid:boolean;size?:number}){return <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">{solid?<rect x="1.5" y="3.5" width="13" height="8" rx="1.5" fill="currentColor" opacity="0.9"/>:<><rect x="1.5" y="3.5" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45"/><rect x="6.5" y="3.5" width="8" height="8" rx="1.5" fill="currentColor" opacity="0.45"/></>}</svg>;}
type TextMarkupToolbarProps={walkthroughId:string;activeTool:string;readOnly?:boolean};
export function TextMarkupToolbar(props:TextMarkupToolbarProps){
 const active=useViewerActiveState(),state=useTextMarkupState(props.walkthroughId);
 const hosts=useSelectedMarkHosts(props.walkthroughId),target=['select','pan'].includes(props.activeTool)?selectedTextMarkupTarget(hosts):null;
 const visible=active.isActive&&active.walkthroughId===props.walkthroughId&&(Boolean(target)||['pan','text-select'].includes(props.activeTool)&&(props.activeTool!=='pan'||!!state.selection));
 return visible?<ActiveTextMarkupToolbar key={target?hosts.flatMap(host=>[...(host.data?.native??[]).map(mark=>mark.stroke.textMarkup?.kind),...(host.data?.imported?.annotations??[]).map(mark=>mark.sourceMarkup?.kind)]).join(':'):state.selection?'selection':'empty'} {...props}/>:null;
}
function ActiveTextMarkupToolbar({walkthroughId,activeTool,readOnly=false}:TextMarkupToolbarProps){
 const actionRow=useContext(TextMarkupActionRowContext);
 const navigation=useTextMarkupNavigation();
 const hostRef=useRef<HTMLDivElement>(null);
 const linkRangeRef=useRef<Range|null>(null);
 const paintRangeRef=useRef<Range|null>(null);
 const [linkPosition,setLinkPosition]=useState<{left:number;top:number;width:number}|null>(null);
 const stored=useTextMarkupState(walkthroughId),hosts=useSelectedMarkHosts(walkthroughId),pickedTarget=['select','pan'].includes(activeTool)?selectedTextMarkupTarget(hosts):null;
 const state={...stored,selection:pickedTarget??stored.selection};
 readOnly=readOnly||Boolean(pickedTarget&&hosts.some(host=>host.locked||host.pending));
 const [linkOpen,setLinkOpen]=useState(false),[mode,setMode]=useState('web'),[value,setValue]=useState(''),[error,setError]=useState(''),[focused,setFocused]=useState<TextMarkupKind|null>(null),[blendOpen,setBlendOpen]=useState(false),[paintKind,setPaintKind]=useState<TextMarkupKind>(()=>hosts[0]?.data?.imported?.annotations[0]?.sourceMarkup?.kind??hosts[0]?.data?.native?.[0]?.stroke.textMarkup?.kind??'highlight');
 const records=[...state.records,...(pickedTarget?importedMarkupMembers(hosts).map(member=>member.record):[])].filter(r=>selectionMatchesRecord(state.selection,r)),types=records.map(r=>r.stroke.textMarkup!.kind),link=records.find(r=>r.stroke.textMarkup?.kind==='link')?.stroke.textMarkup;
 const paintByMark={...state.paint};for(const kind of Object.keys(paintByMark) as TextMarkupKind[]){const record=records.find(r=>r.stroke.textMarkup?.kind===kind);if(record)paintByMark[kind]={color:record.stroke.color,opacity:record.stroke.opacity*100};}
 const source=state.selection?.pages[0],pages=source?documentLinkPages(navigation.entries,source):[],target=source&&link?savedLinkTarget(navigation.entries,source,link):undefined;
 const mainPaintKind=pickedTarget?(hosts[0]?.data?.imported?.annotations[0]?.sourceMarkup?.kind??hosts[0]?.data?.native?.[0]?.stroke.textMarkup?.kind??paintKind):paintKind;
 const selectedPaint=records.find(r=>r.stroke.textMarkup?.kind===mainPaintKind),paint=selectedPaint?{color:selectedPaint.stroke.color,opacity:selectedPaint.stroke.opacity*100}:state.paint[mainPaintKind];
 const overlap=selectedPaint?.stroke.textMarkup?.overlapMode??state.overlapMode;
 const sourceSelection=state.selection?{...state.selection,pages:state.selection.pages.map(p=>({...p,quads:p.quads.map(q=>({x1:q[0].xPct*1e6,y1:q[0].yPct*1e6,x4:q[3].xPct*1e6,y4:q[3].yPct*1e6}))}))}:null;
 const restoreRange=(range:Range|null)=>{
  if(!range?.startContainer.isConnected||!range.endContainer.isConnected)return;
  const native=window.getSelection();native?.removeAllRanges();native?.addRange(range);
 };
 const closePaint=()=>{setFocused(null);restoreRange(paintRangeRef.current);paintRangeRef.current=null;};
 const openPaint=(kind:TextMarkupKind)=>{
  if(focused===kind){closePaint();return;}
  const native=window.getSelection();
  paintRangeRef.current=native?.rangeCount&&!native.isCollapsed?native.getRangeAt(0).cloneRange():linkRangeRef.current;
  setLinkOpen(false);setPaintKind(kind);setFocused(kind);
 };
 const run=(kind:string)=>{
  if(state.busy||readOnly)return;
  setFocused(null);
  if(kind==='link'){const native=window.getSelection();if(!linkOpen&&native?.rangeCount&&!native.isCollapsed)linkRangeRef.current=native.getRangeAt(0).cloneRange();const rect=(actionRow??hostRef.current)?.getBoundingClientRect();if(rect){const width=Math.min(640,window.innerWidth-16);setLinkPosition({left:Math.max(8,Math.min(window.innerWidth-width-8,rect.left)),top:rect.bottom+8,width});}setLinkOpen(!linkOpen);setValue(link?.url??(target?String(pages.indexOf(target)+1):''));setMode(link?.pageTarget||link?.pageNumber?'page':'web');setError('');return;}
  setPaintKind(kind as TextMarkupKind);void textMarkupStore.run(walkthroughId,{kind:kind as TextMarkupKind});
 };
 const changePaint=(kind:TextMarkupKind,color:string,opacity:number,preview=false)=>{
  if(readOnly)return;const next={color,opacity};textMarkupStore.set(walkthroughId,{paint:{...state.paint,[kind]:next}});
  if(!preview&&types.includes(kind))void textMarkupStore.run(walkthroughId,{kind,paint:next});
 };
 const submit=()=>{
  const url=mode==='web'?safeTextMarkupUrl(value):null,pageNumber=mode==='page'?Number(value):undefined;
  if(mode==='web'?!url:!Number.isInteger(pageNumber)||Number(pageNumber)<1){setError(mode==='web'?'Enter an http, https, or mailto link.':'Enter a page number.');return;}
  const destination=pageNumber?pages[pageNumber-1]:undefined;
  if(mode==='page'&&(!destination?.assetId||state.selection?.pages.some(page=>page.floorId!==destination.floorId||(page.assetId&&page.assetId!==destination.assetId)))){setError('That page is not in this PDF.');return;}
  void textMarkupStore.run(walkthroughId,{kind:'link',...(url?{url}:{}),...(destination?.assetId?{pageTarget:{floorId:destination.floorId,assetId:destination.assetId,pageIndex:destination.pageIndex}}:{})});setLinkOpen(false);
 };
 const open=()=>{if(link?.url){const url=safeTextMarkupUrl(link.url);if(url)window.open(url,'_blank','noopener,noreferrer');}else if(target?.assetId){void navigation.open({floorId:target.floorId,assetId:target.assetId,pageIndex:target.pageIndex}).then(ok=>{if(!ok)setError('That page is unavailable.');});}else setError('That page has been removed from this PDF.');};
 const actionBar=readOnly?null:<TextSelectionActionBar selection={sourceSelection} activeMarkupTypes={types} paintByMark={paintByMark} focusedPaintMark={focused} linkEditorOpen={linkOpen} linkEditorPosition={linkPosition} linkMode={mode} linkValue={value} linkError={error} onAction={run} onFocusPaint={kind=>openPaint(kind as TextMarkupKind)} onLinkModeChange={setMode} onLinkValueChange={setValue} onLinkSubmit={submit} onLinkOpen={open} onLinkRemove={()=>{void textMarkupStore.run(walkthroughId,{kind:'link',remove:true});setLinkOpen(false);}} onLinkCancel={()=>{setLinkOpen(false);const range=linkRangeRef.current;linkRangeRef.current=null;if(range?.startContainer.isConnected&&range.endContainer.isConnected){const native=window.getSelection();native?.removeAllRanges();native?.addRange(range);}}} onLinkEscape={()=>{setLinkOpen(false);linkRangeRef.current=null;textMarkupStore.set(walkthroughId,{selection:null});window.getSelection()?.removeAllRanges();}}/>;
 return <div ref={hostRef} data-text-markup-host="" aria-busy={state.busy} className="text-markup-host survey-controls">
  {!readOnly&&<div className="flex h-6 items-center justify-center gap-2" onPointerDown={event=>{if(!(event.target instanceof HTMLInputElement))event.preventDefault();}}>
   <QuickColourDots value={paint.color} onPick={color=>changePaint(mainPaintKind,color,paint.opacity)} onOpenPicker={()=>openPaint(mainPaintKind)}/>
   <AnnotationDropdown preserveFocus open={blendOpen} onOpenChange={setBlendOpen} label="Blend" value={overlap} options={[{value:'layered',label:'See-through'},{value:'uniform',label:'Solid'}]} onSelect={next=>{const overlapMode=next==='uniform'?'uniform':'layered';textMarkupStore.set(walkthroughId,{overlapMode});if(types.includes(mainPaintKind))void textMarkupStore.run(walkthroughId,{kind:mainPaintKind,overlapMode});}} dataMarker="data-blend-menu" preview={<BlendSample solid={overlap==='uniform'}/>} renderOption={option=><><span className="annotation-dropdown__sample"><BlendSample solid={option.value==='uniform'} size={16}/></span><span>{option.label}</span></>} width="var(--chrome-field-w-blend)" contentWidth="var(--chrome-field-w-blend)"/>
  </div>}
  {actionBar&&(actionRow?createPortal(actionBar,actionRow):actionBar)}
  <TextSelectionQuickMenu active={!state.busy} readOnly={readOnly} selection={!pickedTarget&&!linkOpen&&!focused?sourceSelection:null} activeMarkupTypes={types} paintByMark={paintByMark} onAction={run} onCopy={()=>{void copyTextSelection(state.selection!.text).then(ok=>{if(!ok)textMarkupStore.set(walkthroughId,{error:'Could not copy text.'});});}}/>
  {!readOnly&&focused&&<TextMarkupColorPopover getAnchor={()=>actionRow?.querySelector(`[data-text-mark-control="${focused}"] button:last-child`)??hostRef.current} getHost={()=>actionRow??hostRef.current} selectionRect={state.selection?.anchor}><CompactColorPicker escapeClosesPopover color={paintByMark[focused].color} opacity={paintByMark[focused].opacity/100} onClose={closePaint} onChange={(color,opacity,meta)=>changePaint(focused,color,opacity*100,meta?.phase==='preview')}/></TextMarkupColorPopover>}
  {records.some(record=>record.stroke.textMarkup?.kind==='redact'&&record.stroke.textMarkup.applied)&&<p className="px-2 text-xs" role="status">Redacted content is removed from the exported PDF. The source stays unchanged.</p>}
  {state.error&&<p className="px-2 text-xs text-red-500" role="alert">{state.error}</p>}
 </div>;
}
