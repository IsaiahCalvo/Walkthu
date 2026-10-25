'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {IMPORTED_TEXT_MAX_LENGTH} from '@/lib/imported-pdf-text-style';
import {importedTextModel,importedTextFormat} from './selection/imported-text-model';
import {runSelectedMarkCommand} from './selection/selected-mark-commands';
import {selectedMarkHosts} from './selection/selected-mark-host';
import {TextEditorActions} from './stroke-layer/text-editor-actions';
import {buildPlainTextContentStyle} from './survey/utils/textContentStyle';
import {registerLightPopover} from './survey/components/dismissRules';
import type {PdfImportedAnnotation} from './pdf-imported-annotations';
/** Source TextEditOverlay entry/commit contract, using the confirmed host command. */
export function ImportedFreeTextEditor({walkthroughId,annotation,userScale,screenScale,pageWidth,pageHeight,onClose}:{walkthroughId:string;annotation:PdfImportedAnnotation;userScale:number;screenScale:number;pageWidth:number;pageHeight:number;onClose:()=>void}){
 const [initial]=useState(()=>importedTextModel(annotation).value??'');
 const [draftValue,setDraftValue]=useState(initial),value=useRef(initial),[error,setError]=useState<string|null>(null),[saving,setSaving]=useState(false),[height,setHeight]=useState(annotation.height),input=useRef<HTMLDivElement>(null),savingRef=useRef(false);
 const model=importedTextModel(annotation),format=importedTextFormat(annotation);
 useLayoutEffect(()=>{const node=input.current;if(!node)return;node.textContent=initial;node.focus({preventScroll:true});const selection=window.getSelection(),range=document.createRange();range.selectNodeContents(node);range.collapse(false);selection?.removeAllRanges();selection?.addRange(range);},[initial]);
 // The viewer chrome font rule uses !important; text content owns its font.
 useLayoutEffect(()=>{input.current?.style.setProperty('font-family',model.fontFamily??'Helvetica','important');},[model.fontFamily]);
 const save=async()=>{
  if(savingRef.current)return;
  const text=input.current?.innerText??value.current;
  if(Array.from(text).length>IMPORTED_TEXT_MAX_LENGTH){setError(`Use at most ${IMPORTED_TEXT_MAX_LENGTH} characters.`);return;}
  if(!text.trim()){setError('Enter text before saving.');return;}
  if(text===initial){onClose();return;}
  savingRef.current=true;setSaving(true);
  const result=await runSelectedMarkCommand(selectedMarkHosts(walkthroughId),{type:'text',patch:{value:text}});
  savingRef.current=false;setSaving(false);if(result.ok)onClose();else setError(result.reason??'Could not save text.');
 };
 const saveRef=useRef(save);useLayoutEffect(()=>{saveRef.current=save;});
 useEffect(()=>{
  const inside=(target:EventTarget|null)=>target instanceof Element&&Boolean(target.closest('[data-imported-text-editor], [data-text-edit-actions]'));
  const passes=(target:EventTarget|null)=>target instanceof Element&&Boolean(target.closest('[data-rich-text-toolbar], [data-annotation-dropdown-popover], [data-mini-toolbar], [data-font-color-picker]'));
  const commit=()=>{void saveRef.current();};
  const unregister=registerLightPopover({kind:'typing',close:commit,contains:inside,typingField:()=>input.current,endTyping:commit,passes,escape:false});
  const key=(event:KeyboardEvent)=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();commit();}};
  const press=(event:PointerEvent)=>{if(!inside(event.target)&&!passes(event.target))commit();};
  document.addEventListener('keydown',key,true);document.addEventListener('pointerdown',press,true);
  return()=>{unregister();document.removeEventListener('keydown',key,true);document.removeEventListener('pointerdown',press,true);};
 },[]);
 const fontSize=model.fontSizePx??16,pad=6,delta=(height-annotation.height)/2,radians=annotation.rotation*Math.PI/180;
 const draftLeft=annotation.left-Math.sin(radians)*delta,draftTop=annotation.top+(Math.cos(radians)-1)*delta;
 return <>
  <div data-imported-text-frame="" style={{position:'absolute',left:annotation.left*userScale,top:annotation.top*userScale,width:annotation.width*userScale,height:annotation.height*userScale,transform:`rotate(${annotation.rotation}deg)`,transformOrigin:'50% 50%',zIndex:100,pointerEvents:'none'}}>
  <div data-imported-text-editor="" data-text-edit-overlay="" data-pan-interactive="true" style={{position:'absolute',left:0,top:0,width:annotation.width,height:Math.max(height,annotation.height),transform:`scale(${userScale})`,transformOrigin:'top left',zIndex:100,pointerEvents:'auto',border:`${format.borderWidth??0}px solid ${format.borderColor??'transparent'}`,background:format.fillColor??'transparent'}} onPointerDown={event=>event.stopPropagation()} onClick={event=>event.stopPropagation()}>
   <div style={{position:'absolute',left:pad,top:pad,...buildPlainTextContentStyle({innerWidth:Math.max(1,annotation.width-pad*2),innerDisplayHeight:Math.max(1,height-pad*2+fontSize*.35),fontSize,fontFamily:model.fontFamily,fontWeight:model.bold?'bold':'normal',fontStyle:model.italic?'italic':'normal',color:model.color,textAlign:model.textAlign,verticalAlign:model.verticalAlign,underline:model.underline,linethrough:model.strike})}}>
    <div ref={input} role="textbox" aria-label="Edit imported text" aria-multiline="true" contentEditable={saving?false:'plaintext-only'} suppressContentEditableWarning spellCheck={false} onInput={()=>{value.current=input.current?.innerText??'';setDraftValue(value.current);setHeight(Math.min(pageHeight-annotation.top,Math.max(annotation.height,(input.current?.scrollHeight??0)+pad*2)));}} style={{width:'100%',outline:'none',caretColor:'var(--accent)',minHeight:'1em',flexShrink:0}}/>
   </div>
   {error?<div role="alert" className="bg-[var(--bg-elev-2)] p-2 text-xs" style={{position:'absolute',top:'100%'}}>{error}</div>:null}
  </div>
  </div>
  <TextEditorActions inputRef={input} draft={{annotationId:annotation.id,kind:'text',value:draftValue,box:{x:draftLeft,y:draftTop,width:annotation.width,height,angle:annotation.rotation}}} width={pageWidth} height={pageHeight} fontSize={fontSize} scale={screenScale} onCommit={()=>void save()} onCancel={()=>{if(!saving)onClose();}}/>
 </>;
}
