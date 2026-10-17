// SPDX-License-Identifier: MIT
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {AppState,BackHandler,Pressable,Text,View} from "react-native";
import {IndoorCaptureSession} from "../../src/features/capture/IndoorCaptureSession";
import type {IndoorCaptureProcessor,NativeCaptureFrame,NativeImuBatch} from "../../src/features/capture/indoor-capture-controller";
import type {NativeCloseEvidence,NativeSourceOutput} from "./capture-adapter";
import {useNativeBasaltSource} from "./ui/useNativeBasaltSource";
export type NativeBasaltIndoorSessionProps=Readonly<{ownerScope:string;onClose():void;onDiagnostic?(output:NativeSourceOutput|null):void}>;
/** Optional acquired source. No position/viewer event is published by this ABI1 transport route. */
export function NativeBasaltIndoorSession(props:NativeBasaltIndoorSessionProps){
 if(!props.ownerScope||props.ownerScope.length>256)return <Text>Native camera processing unavailable.</Text>;
 return <NativeBasaltOwner key={props.ownerScope} {...props}/>;
}
function NativeBasaltOwner(props:NativeBasaltIndoorSessionProps){
 const [enabled,setEnabled]=useState(false),[blocked,setBlocked]=useState(false);
 const [message,setMessage]=useState("Camera model accuracy is unmeasured. Position output is unavailable.");
 const retired=useCallback((disposed:boolean,exit:boolean)=>{
  setEnabled(false);setBlocked(!disposed);
  setMessage(disposed?"Native camera processing stopped.":"Native process exit unconfirmed. Close this source before trying again.");
  if(exit&&disposed)props.onClose();
 },[props]);
 if(enabled)return <NativeBasaltRun {...props} onRetired={retired}/>;
 return <View><Text>{message}</Text>
  <Pressable accessibilityRole="checkbox" accessibilityState={{checked:false}} disabled={blocked||AppState.currentState!=="active"} onPress={()=>setEnabled(true)}><Text>Use experimental native camera processing</Text></Pressable>
  <Pressable accessibilityRole="button" onPress={props.onClose}><Text>Close</Text></Pressable>
 </View>;
}
type RunProps=NativeBasaltIndoorSessionProps&{onRetired(disposed:boolean,exit:boolean):void};
function NativeBasaltRun(props:RunProps){
 const [stopping,setStopping]=useState(false);
 type Owner={live:boolean;retired:boolean;closing:Promise<NativeCloseEvidence>|null;exit:boolean;completed:boolean};
 const lifetime=useRef<Owner|null>(null),latest=useRef(props);
 useLayoutEffect(()=>{latest.current=props;},[props]);
 useLayoutEffect(()=>{const owner:Owner={live:true,retired:false,closing:null,exit:false,completed:false};lifetime.current=owner;return()=>{owner.live=false;};},[]);
 const runtime=useNativeBasaltSource({enabled:true,onDiagnostic:props.onDiagnostic});
 const retire=useCallback(async(owner:Owner,close:()=>Promise<NativeCloseEvidence>,exit:boolean)=>{
  owner.exit=owner.exit||exit;
  if(!owner.closing){owner.retired=true;owner.closing=close();}
  if(owner.live&&lifetime.current===owner)setStopping(true);
  let disposed=false;try{disposed=(await owner.closing).disposed===true;}catch{/* Unconfirmed exit blocks reuse. */}
  if(!owner.live||lifetime.current!==owner||owner.completed)return;owner.completed=true;
  latest.current.onRetired(disposed,owner.exit);
 },[]);
 const stop=useCallback((exit:boolean)=>{const owner=lifetime.current;if(owner)return retire(owner,runtime.close,exit);},[retire,runtime.close]);
 const capture=useMemo<IndoorCaptureProcessor|undefined>(()=>{
  const source=runtime.processor;if(!source)return undefined;
  let acquired:Owner|null=null;
  const bind=()=>{const owner=acquired??lifetime.current;if(!owner||!owner.live||owner.retired||lifetime.current!==owner)throw Error("native-session-retired");acquired=owner;return owner;};
  return {
   processFrame(frame:NativeCaptureFrame){bind();return source.processFrame(frame);},
   processImu(batch:NativeImuBatch){bind();return source.processImu?.(batch);},
   // Permission-free controller setup/reset is not an acquired native source.
   // Later reset closes the exact source captured here, never a replacement hook owner.
   reset(){if(acquired)void retire(acquired,runtime.close,false);},
  };
 },[runtime.processor,runtime.close,retire]);
 useEffect(()=>{const sub=AppState.addEventListener("change",value=>{if(value!=="active")void stop(false);});return()=>sub.remove();},[stop]);
 useEffect(()=>{const sub=BackHandler.addEventListener("hardwareBackPress",()=>{void stop(true);return true;});return()=>sub.remove();},[stop]);
 return <View>
  {runtime.status==="ready"&&runtime.processor&&!stopping?<>
   <Text>Native camera processing · position unavailable</Text>
   <IndoorCaptureSession presentation="source-only" outputProfile="tracking-320x240" frameScheduling="completion-ack" processor={capture} onClose={()=>{void stop(true);}}/>
  </>:<Text>{runtime.status==="checking"?"Checking native camera support.":"Native camera processing unavailable in this build."}</Text>}
  <Pressable accessibilityRole="button" disabled={stopping} onPress={()=>{void stop(true);}}><Text>{stopping?"Stopping…":"Close"}</Text></Pressable>
 </View>;
}
