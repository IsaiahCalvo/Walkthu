// SPDX-License-Identifier: MIT
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from "react";
import {AppState,BackHandler,Pressable,StyleSheet,Text,View} from "react-native";
import type {IndoorTrackingEvent} from "@walkthrough/shared";
import {useOfflineOriginalFlowNativeSource} from "../../../../../experiments/basalt-frontend-pipeline/native-worker-host/OfflineOriginalFlowNativeHost";
import {useOfflineGenericOriginalFlowNativeSource} from "../../../../../experiments/basalt-generic-native-worker/native-worker-host/OfflineOriginalFlowNativeHost";
import type {OriginalFlowSourceEvidence as GenericFlowSourceEvidence, OriginalFlowNativeState as GenericFlowNativeState} from "../../../../../experiments/basalt-generic-native-worker/controller.mjs";
import type {OriginalFlowNativeState,OriginalFlowSourceEvidence} from "../../../../../experiments/original-flow-native-runtime/controller.mjs";
import type {BasaltConditionalCandidate} from "../../../../../experiments/basalt-frontend-pipeline/rolling/provider";
import {createOriginalFlowWorkerStatus,type OriginalFlowWorkerStatus} from "./original-flow-worker-status";
import {IndoorCaptureSession,type IndoorCaptureDiagnostics} from "./IndoorCaptureSession";
import type {IndoorCaptureProcessor,NativeCaptureFrame} from "./indoor-capture-controller";
import {createNativeAuxiliarySource,type NativeAuxiliarySourceScope} from "./native-auxiliary-source";
import type {NativeAuxiliaryDelivery} from "../../../../../experiments/native-auxiliary-adapter/transport";
import {createOriginalFlowViewerSource,type OriginalFlowSessionDiagnostic} from "./original-flow-viewer-source";
export type OriginalFlowIndoorSessionProps={ownerScope:string;variant?:"baseline659"|"generic321a";onEvent(event:IndoorTrackingEvent,diagnostic:OriginalFlowSessionDiagnostic):void;onClose():void;onAuxiliary?(delivery:NativeAuxiliaryDelivery):void;onWorkerDiagnostics?(status:OriginalFlowWorkerStatus):void};
export function OriginalFlowIndoorSession(props:OriginalFlowIndoorSessionProps){
  if(!props.ownerScope||props.ownerScope.length>256)return <Text>Camera tracking unavailable.</Text>;
  return <OriginalFlowOwner key={props.ownerScope+":"+(props.variant??"baseline659")} {...props}/>;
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
function createRunOwner(variant:OriginalFlowIndoorSessionProps["variant"]="baseline659"){return{mounted:false,retired:false,frame:null as NativeCaptureFrame|null,emitter:null as ReturnType<typeof createOriginalFlowViewerSource>|null,
  auxiliary:null as ReturnType<typeof createNativeAuxiliarySource>|null,close:null as Promise<boolean>|null,closeMenu:false,hasCandidate:false,workerStatus:createOriginalFlowWorkerStatus(variant==="generic321a"?"walkthu-generic-original-flow-native-runtime/v1":"walkthu-original-flow-native-runtime/v1")};}
type RunOwner=ReturnType<typeof createRunOwner>;
function OriginalFlowRun(props:OriginalFlowIndoorSessionProps&{active:boolean;onRetire(confirmed:boolean):void}){
  const epoch=useId(),latest=useRef(props);useLayoutEffect(()=>{latest.current=props;},[props]);
  const [status,setStatus]=useState("Preparing camera tracking."),[stopping,setStopping]=useState(false);
  const state=useRef(createRunOwner(props.variant)),lifetime=useRef(0);
  const runtimeRef=useRef<ReturnType<typeof useOfflineOriginalFlowNativeSource>|ReturnType<typeof useOfflineGenericOriginalFlowNativeSource>|null>(null);
  const publishDiagnostics=useCallback((value:OriginalFlowWorkerStatus)=>{try{latest.current.onWorkerDiagnostics?.(value);}catch{/* Diagnostics cannot alter a native ACK or ABI result. */}},[]);
  const retire=useCallback((reason:string,closeMenu=false,owner:RunOwner=state.current)=>{
    owner.closeMenu=owner.closeMenu||closeMenu;
    if(!owner.close){owner.retired=true;owner.frame=null;owner.auxiliary?.close();try{owner.emitter?.retire(reason);}catch{/* The viewer cannot retain authority after source retirement. */}
      if(owner.mounted&&state.current===owner){publishDiagnostics(owner.workerStatus.retire(reason));setStopping(true);setStatus("Stopping camera tracking.");}
      owner.close=(async()=>{try{const response=await runtimeRef.current?.close();return response?.disposed===true;}catch{return false;}})();
      void owner.close.then(confirmed=>{if(!owner.mounted||state.current!==owner)return;publishDiagnostics(owner.workerStatus.closed(confirmed));if(owner.closeMenu)latest.current.onClose();else latest.current.onRetire(confirmed);});
    }
    return owner.close;
  },[publishDiagnostics]);
  const onCandidate=useCallback((candidate:BasaltConditionalCandidate|null,evidence:OriginalFlowSourceEvidence|GenericFlowSourceEvidence|null)=>{
    const owner=state.current;if(!owner.mounted||owner.retired)return;
    publishDiagnostics(owner.workerStatus.consumed(evidence,owner.frame));
    if(!owner.emitter?.accept(candidate,evidence,owner.frame)||owner.emitter.isRetired()){void retire("original-flow-current-evidence-lost");return;}
    if(candidate){owner.hasCandidate=true;setStatus("Experimental camera signal active.");}
  },[retire,publishDiagnostics]);
  const onState=useCallback((value:OriginalFlowNativeState|GenericFlowNativeState)=>{const owner=state.current;if(!owner.mounted||owner.retired)return;
    publishDiagnostics(owner.workerStatus.worker(value));
    if(value.phase==="failed"||value.phase==="retired"||value.phase==="retiring"){void retire("original-flow-runtime-retired");return;}
    if(!owner.hasCandidate)setStatus(value.phase==="waiting-model"?"Camera model unavailable.":value.completedFrames>0?"Camera frames processed; waiting for a tracking signal.":"Looking for a tracking signal.");
  },[retire,publishDiagnostics]);
  const baseline=useOfflineOriginalFlowNativeSource({enabled:props.variant!=="generic321a",onState,onCandidate});
  const generic=useOfflineGenericOriginalFlowNativeSource({enabled:props.variant==="generic321a",onState,onCandidate});
  const runtime=props.variant==="generic321a"?generic:baseline;
  useLayoutEffect(()=>{runtimeRef.current=runtime;},[runtime]);
  useEffect(()=>{const owner=state.current;if(owner.mounted&&!owner.retired&&(runtime.availability?.status==="unavailable"||runtime.availability?.status==="failed"))publishDiagnostics(owner.workerStatus.unavailable());},[runtime.availability?.status,publishDiagnostics]);
  useLayoutEffect(()=>{const owner=createRunOwner(props.variant);state.current=owner;owner.mounted=true;const sequence=++lifetime.current;publishDiagnostics(owner.workerStatus.snapshot());owner.auxiliary=createNativeAuxiliarySource(props.ownerScope,()=>performance.now(),delivery=>{if(owner.mounted&&!owner.retired&&state.current===owner)return latest.current.onAuxiliary?.(delivery);});owner.emitter=createOriginalFlowViewerSource({variant:props.variant,epoch:"original-flow-session-"+epoch+"-lifetime-"+sequence,nowMs:()=>performance.now(),onEvent:(event,diagnostic)=>latest.current.onEvent(event,diagnostic)});
    return()=>{owner.mounted=false;void retire("original-flow-session-unmounted",false,owner);};
  },[epoch,retire,publishDiagnostics,props.ownerScope,props.variant]);
  useEffect(()=>{if(!props.active)void retire("original-flow-app-inactive");},[props.active,retire]);
  useEffect(()=>{const back=BackHandler.addEventListener("hardwareBackPress",()=>{void retire("original-flow-back",true);return true;});return()=>back.remove();},[retire]);
  const capture=useMemo(()=>{
    // A capture controller may reset during effect replay before any camera start.
    // Bind reset to the owner that actually entered permission/acquisition, never
    // whichever replacement happens to be current when an old cleanup runs.
    let owner:RunOwner|null=null;
    const bind=()=>{owner??=state.current;return owner;};
    const processor:IndoorCaptureProcessor|undefined=runtime.processor?{
      processingCapabilities:{protocol:"walkthu-original-flow-native-runtime/v1",maxFeatureCount:512},
      ...(props.variant==="generic321a"?{cameraOwnership:{protocol:"walkthu-owned-latest-camera/v1" as const,
        admitFrame(frame:NativeCaptureFrame){const target=bind();if(target.retired||!target.mounted||state.current!==target)throw Error("original-flow-source-retired");return generic.processor!.admitOwnedCameraFrame(frame);},
        async dispose(){const target=bind();if(await retire("original-flow-owned-camera-retired",false,target)!==true)throw Error("original-flow-dispose-unconfirmed");},
      }}:{}),
      async processFrame(frame){const target=bind();if(target.retired||!target.mounted||state.current!==target)throw Error("original-flow-source-retired");target.frame=frame;try{return await runtime.processor!.processFrame(frame);}finally{if(target.frame===frame)target.frame=null;}},
      processImu(batch){const target=bind();if(target.retired||!target.mounted||state.current!==target)throw Error("original-flow-source-retired");return runtime.processor!.processImu?.(batch);},
      processAuxiliary(batch){const target=bind();if(!target.retired&&target.mounted&&state.current===target)target.auxiliary?.processAuxiliary(batch);},
      reset(){if(owner)void retire("original-flow-camera-stopped",false,owner);},
    }:undefined;
    return{processor,sourceScope(scope:NativeAuxiliarySourceScope){
      // An unadmitted effect cleanup has no acquired source to bind. Inactive
      // scope still withdraws an existing owner, without latching a replayed one.
      const target=scope.active?bind():owner;
      if(target?.mounted&&!target.retired&&state.current===target)target.auxiliary?.scope(scope);
    },diagnostics(value:IndoorCaptureDiagnostics){
      const target=value.active||value.phase==="permission"?bind():owner??state.current;
      if(target.mounted&&!target.retired&&state.current===target)publishDiagnostics(target.workerStatus.capture(value));
    }};
  },[runtime.processor,generic.processor,props.variant,retire,publishDiagnostics]);
  return <View style={styles.root}>{runtime.host}
    <Text style={styles.status}>{(runtime.availability?.status==="unavailable"||runtime.availability?.status==="failed")?"Experimental camera tracking unavailable in this build.":status}</Text>
    {runtime.processor&&!stopping?<IndoorCaptureSession presentation="source-only" outputProfile="tracking-320x240" frameScheduling={props.variant==="generic321a"?"owned-latest":"completion-ack"} processor={capture.processor} onDiagnostics={capture.diagnostics} onSourceScope={capture.sourceScope} onClose={()=>{void retire("original-flow-source-closed",true);}}/>:
      <Pressable accessibilityRole="button" onPress={()=>{void retire("original-flow-source-closed",true);}}><Text style={styles.text}>Close</Text></Pressable>}
  </View>;
}
const styles=StyleSheet.create({root:{flex:1,backgroundColor:"#101318"},control:{padding:12},text:{color:"#fff"},status:{color:"#c2c8d0",fontSize:12,padding:12}});
