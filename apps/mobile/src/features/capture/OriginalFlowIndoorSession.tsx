// SPDX-License-Identifier: MIT
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import {AppState,BackHandler,Pressable,StyleSheet,Text,View} from "react-native";
import type {IndoorTrackingEvent} from "@walkthrough/shared";
import {useOfflineOriginalFlowNativeSource} from "../../../../../experiments/basalt-frontend-pipeline/native-worker-host/OfflineOriginalFlowNativeHost";
import type {OriginalFlowNativeState,OriginalFlowSourceEvidence} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import type {BasaltConditionalCandidate} from "../../../../../experiments/basalt-frontend-pipeline/rolling/provider";
import {IndoorCaptureSession} from "./IndoorCaptureSession";
import type {IndoorCaptureProcessor,NativeCaptureFrame} from "./indoor-capture-controller";
import {createOriginalFlowViewerSource,type OriginalFlowSessionDiagnostic} from "./original-flow-viewer-source";
export type OriginalFlowIndoorSessionProps={ownerScope:string;onEvent(event:IndoorTrackingEvent,diagnostic:OriginalFlowSessionDiagnostic):void;onClose():void};
export function OriginalFlowIndoorSession(props:OriginalFlowIndoorSessionProps){
  if(!props.ownerScope||props.ownerScope.length>256)return <Text>Camera tracking unavailable.</Text>;
  return <OriginalFlowOwner key={props.ownerScope} {...props}/>;
}
function OriginalFlowOwner(props:OriginalFlowIndoorSessionProps){
  const [enabled,setEnabled]=useState(false),[active,setActive]=useState(AppState.currentState==="active"),[blocked,setBlocked]=useState(false);
  const [message,setMessage]=useState("Enable experimental tracking to start.");
  const latest=useRef(props);useLayoutEffect(()=>{latest.current=props;},[props]);
  useEffect(()=>{const state=AppState.addEventListener("change",value=>setActive(value==="active"));return()=>state.remove();},[]);
  const retired=useCallback((confirmed:boolean)=>{setEnabled(false);setBlocked(!confirmed);setMessage(confirmed?"Tracking stopped. Start again when ready.":"Tracking stopped. Close this source before trying again.");},[]);
  return <View style={styles.root}>
    <Pressable accessibilityRole="checkbox" accessibilityState={{checked:enabled}} disabled={!active||blocked||enabled}
      onPress={()=>setEnabled(true)} style={styles.control}><Text style={styles.text}>{enabled?"☑":"☐"} Use experimental camera tracking</Text></Pressable>
    {enabled?<OriginalFlowRun {...props} active={active} onRetire={retired}/>:<>
      <Text style={styles.status}>{message}</Text><Text style={styles.status}>Camera and gravity model accuracy is unmeasured.</Text>
      <Pressable accessibilityRole="button" onPress={()=>latest.current.onClose()}><Text style={styles.text}>Close</Text></Pressable>
    </>}
  </View>;
}
function OriginalFlowRun(props:OriginalFlowIndoorSessionProps&{active:boolean;onRetire(confirmed:boolean):void}){
  const epoch=useId(),latest=useRef(props);useLayoutEffect(()=>{latest.current=props;},[props]);
  const [status,setStatus]=useState("Preparing camera tracking."),[stopping,setStopping]=useState(false);
  const state=useRef({mounted:false,retired:false,frame:null as NativeCaptureFrame|null,emitter:null as ReturnType<typeof createOriginalFlowViewerSource>|null,
    close:null as Promise<boolean>|null,closeMenu:false});
  const runtimeRef=useRef<ReturnType<typeof useOfflineOriginalFlowNativeSource>|null>(null);
  const retire=useCallback((reason:string,closeMenu=false)=>{
    const owner=state.current;
    owner.closeMenu=owner.closeMenu||closeMenu;
    if(!owner.close){owner.retired=true;owner.frame=null;try{owner.emitter?.retire(reason);}catch{/* The viewer cannot retain authority after source retirement. */}
      if(owner.mounted){setStopping(true);setStatus("Stopping camera tracking.");}
      owner.close=(async()=>{try{const response=await runtimeRef.current?.close();return response?.disposed===true;}catch{return false;}})();
      void owner.close.then(confirmed=>{if(!owner.mounted)return;if(owner.closeMenu)latest.current.onClose();else latest.current.onRetire(confirmed);});
    }
    return owner.close;
  },[]);
  const onCandidate=useCallback((candidate:BasaltConditionalCandidate|null,evidence:OriginalFlowSourceEvidence|null)=>{
    const owner=state.current;if(!owner.mounted||owner.retired)return;
    if(!owner.emitter?.accept(candidate,evidence,owner.frame)||owner.emitter.isRetired())void retire("original-flow-current-evidence-lost");
  },[retire]);
  const onState=useCallback((value:OriginalFlowNativeState)=>{const owner=state.current;if(!owner.mounted||owner.retired)return;
    if(value.phase==="failed"||value.phase==="retired"||value.phase==="retiring"){void retire("original-flow-runtime-retired");return;}
    setStatus(value.phase==="waiting-model"?"Camera model unavailable.":value.completedFrames>0?"Camera tracking signal received.":"Looking for a tracking signal.");
  },[retire]);
  const runtime=useOfflineOriginalFlowNativeSource({enabled:true,onState,onCandidate});
  useLayoutEffect(()=>{runtimeRef.current=runtime;},[runtime]);
  useLayoutEffect(()=>{const owner=state.current;owner.mounted=true;owner.emitter=createOriginalFlowViewerSource({epoch:"original-flow-session-"+epoch,nowMs:()=>performance.now(),onEvent:(event,diagnostic)=>latest.current.onEvent(event,diagnostic)});
    return()=>{owner.mounted=false;void retire("original-flow-session-unmounted");};
  },[epoch,retire]);
  useEffect(()=>{if(!props.active)void retire("original-flow-app-inactive");},[props.active,retire]);
  useEffect(()=>{const back=BackHandler.addEventListener("hardwareBackPress",()=>{void retire("original-flow-back",true);return true;});return()=>back.remove();},[retire]);
  const processor=useMemo<IndoorCaptureProcessor|undefined>(()=>runtime.processor?{
    processingCapabilities:{protocol:"walkthu-original-flow-native-runtime/v1",maxFeatureCount:512},
    async processFrame(frame){const owner=state.current;if(owner.retired)throw Error("original-flow-source-retired");owner.frame=frame;try{return await runtime.processor!.processFrame(frame);}finally{if(owner.frame===frame)owner.frame=null;}},
    processImu:batch=>runtime.processor!.processImu?.(batch),
    reset(){void retire("original-flow-camera-stopped");},
  }:undefined,[runtime.processor,retire]);
  return <View style={styles.root}>{runtime.host}
    <Text style={styles.status}>{runtime.availability?.status==="unavailable"?"Experimental camera tracking unavailable in this build.":status}</Text>
    {processor&&!stopping?<IndoorCaptureSession presentation="source-only" outputProfile="tracking-320x240" processor={processor} onClose={()=>{void retire("original-flow-source-closed",true);}}/>:
      <Pressable accessibilityRole="button" onPress={()=>{void retire("original-flow-source-closed",true);}}><Text style={styles.text}>Close</Text></Pressable>}
  </View>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:"#101318"},control:{padding:12},text:{color:"#fff"},status:{color:"#c2c8d0",fontSize:12,padding:12}});
