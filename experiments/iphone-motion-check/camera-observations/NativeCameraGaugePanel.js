import React, {useEffect,useRef,useState} from 'react';
import {AppState,StyleSheet,Text,View} from 'react-native';
import {NativeCameraObservationPanel} from './NativeCameraObservationPanel';
import {createIsolatedGaugeBridge} from './gauge-worker/host-bridge.mjs';
import {NativeGaugeWorkerView} from './gauge-worker/NativeGaugeWorkerView';
import {cameraGaugePresentation,GEOMETRY_READBACK_PROFILE,PROVISIONAL_GEOMETRY_CAMERA_MODEL} from './gauge-worker/model.mjs';
import processing from './live-gauge-processing.json';
const declaration=Object.freeze({protocol:'walkthu-go-declared-processing-source/v1',processingImplementationSha256:processing.processingImplementationSha256});

/** Actual geometry executes in a local WebView JS realm. The recorder owns only
 * a bounded feature FIFO and current-source validation, never a solver call.
 */
export function NativeCameraGaugePanel(props){
 const [view,setView]=useState(null),[bridge,setBridge]=useState(null);
 const latest=useRef(props);latest.current=props;
 const mounted=useRef(false),controller=useRef(null),transport=useRef(null),lastPaint=useRef(-Infinity),lastKind=useRef(null);
 const callbacks=useRef(null);
 if(!callbacks.current)callbacks.current={
  onLocalSource:pipeline=>{
   if(!latest.current.running||AppState.currentState!=='active')return()=>{};
   return controller.current?.attachPipeline(pipeline)??(()=>{});
  },
  onLocalFeatures:read=>{controller.current?.onLocalFeatures(read);},
 };
 useEffect(()=>{
  mounted.current=true;
  const current=createIsolatedGaugeBridge({sessionKey:props.sessionKey,model:PROVISIONAL_GEOMETRY_CAMERA_MODEL,
   send:message=>{if(!transport.current)throw Error('worker-transport-unavailable');transport.current(message);},
   onChange:event=>{
    if(!mounted.current)return;
    const clock=performance.now(),kind=event.cameraGauge?'gauge':`${event.state}:${event.reason}`;
    if(kind!==lastKind.current||clock-lastPaint.current>=250){lastKind.current=kind;lastPaint.current=clock;setView(cameraGaugePresentation(event));}
   }});
  controller.current=current;setBridge(current);
  const suspend=()=>{current.setActive(false);};
  if(props.gaugeLifetime)props.gaugeLifetime.current=suspend;
  const listener=AppState.addEventListener('change',state=>{if(state!=='active')suspend();else current.setActive(latest.current.running);});
  current.setActive(props.running&&AppState.currentState==='active');
  return()=>{
   mounted.current=false;if(props.gaugeLifetime?.current===suspend)props.gaugeLifetime.current=null;
   listener.remove();current.dispose();if(controller.current===current)controller.current=null;
  };
 },[]);
 useEffect(()=>{controller.current?.setActive(props.running&&AppState.currentState==='active');},[props.running]);
 const position=view?.position;
 const title=position?'Relative camera geometry':view?.state==='lagging'?'Camera geometry catching up':view?.state==='unavailable'?'Camera geometry unavailable':view?.state==='retired'?'Camera geometry paused':'Waiting for camera geometry';
 return <View>
  {bridge&&<NativeGaugeWorkerView key={bridge.channel} bridge={bridge} transport={transport}/>}
  <NativeCameraObservationPanel {...props} {...callbacks.current} localProcessingDeclaration={declaration} readbackProfile={GEOMETRY_READBACK_PROFILE}/>
  {view&&<View style={styles.detail} accessibilityLiveRegion="polite">
   <Text style={styles.title}>{title}</Text><Text style={styles.caption}>Uncalibrated · building position unknown</Text>
   {position&&<Text style={styles.caption}>{position.map(x=>x.toFixed(2)).join(' · ')} relative units · read {view.ordinal}</Text>}
  </View>}
 </View>;
}
const styles=StyleSheet.create({detail:{paddingHorizontal:12,paddingVertical:8},title:{fontSize:12,color:'#43576b',fontWeight:'500'},caption:{fontSize:11,color:'#637587',marginTop:3}});
