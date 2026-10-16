// SPDX-License-Identifier: MIT
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AppState,BackHandler,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {getOriginalFlowAssetFactory} from '../../../apps/mobile/modules/walkthu-vio-assets/original-flow';
import {NativeWorkerHost} from '../../native-worker-vio/NativeWorkerHost';
import type {OriginalFlowBridgeBinding} from './bridge-factory.mjs';
import {createAuthoredNativeFlowCase} from './authored/case.mjs';
import {authoredFlowMarker,createAuthoredOriginalFlowCheck,initialAuthoredFlowState} from './authored/check.mjs';
import type {AuthoredFlowState} from './authored/check.mjs';
let owners=0;
/** Explicit synthetic route. No capture view, permission, acquired provider or event sink. */
export function AuthoredOriginalFlowSelfTest(props:{onClose():void;onResult?(state:AuthoredFlowState):void}){
 const [state,setState]=useState(initialAuthoredFlowState),[host,setHost]=useState<{key:string;binding:OriginalFlowBridgeBinding;origin:string}|null>(null);
 const latest=useRef(props),pendingRetirement=useRef<Promise<unknown>>(Promise.resolve()),cancel=useRef<(()=>Promise<unknown>)|null>(null);
 useLayoutEffect(()=>{latest.current=props;},[props]);
 useEffect(()=>{
  if(++owners>Number.MAX_SAFE_INTEGER)throw Error('authored-flow-owner-overflow');
  const context='authored-original-flow-'+owners,previous=pendingRetirement.current;let live=true,cancelled=false,check:ReturnType<typeof createAuthoredOriginalFlowCheck>|null=null;
  const publish=(value:AuthoredFlowState)=>{if(!live)return;setState(value);try{latest.current.onResult?.(value);}catch{}};
  const close=async()=>{cancelled=true;if(!check&&live)publish({...initialAuthoredFlowState(),phase:'cancelled',reason:'retired-before-start'});await check?.retire();};const exit=async()=>{await close();if(live)latest.current.onClose();};cancel.current=exit;
  const start=async()=>{
   try{
    await previous;if(!live||cancelled)return;if(AppState.currentState!=='active'){publish({...initialAuthoredFlowState(),phase:'cancelled',reason:'app-not-active'});return;}
    if(Platform.OS!=='android'){publish({...initialAuthoredFlowState(),phase:'failed',reason:'android-new-assets-required'});return;}
    const assetFactory=getOriginalFlowAssetFactory();if(!assetFactory){publish({...initialAuthoredFlowState(),phase:'failed',reason:'new-original-flow-assets-unavailable'});return;}
    check=createAuthoredOriginalFlowCheck({assetFactory,context,createFixture:createAuthoredNativeFlowCase,onChange:publish,mountHost:value=>{if(live)setHost({key:context,...value});},unmountHost:()=>setHost(current=>current?.key===context?null:current)});
    await check.run();
   }catch{if(live)publish({...initialAuthoredFlowState(),phase:'failed',reason:'authored-owner-start-or-retirement-failed'});}
  };
  const halt=()=>{const done=close();pendingRetirement.current=done;void done.catch(()=>{});return done;};
  const app=AppState.addEventListener('change',value=>{if(value!=='active')void halt();});
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(!live)return false;void exit();return true;});
  void start();return()=>{live=false;void halt();if(cancel.current===exit)cancel.current=null;app.remove();back.remove();};
 },[]);
 return <View style={styles.root}>
  <Text style={styles.title}>Authored OriginalFlow check</Text>
  <Text style={styles.note}>Synthetic native-wire packets only · no camera, acquired calibration or position</Text>
  <Text style={styles.note}>Actual module frames {state.completedFrames}/4 · {state.phase}</Text>
  <Text accessible testID="indoor-authored-original-flow-result" accessibilityLabel={authoredFlowMarker(state)} style={styles.marker}>{authoredFlowMarker(state)}</Text>
  {host?<NativeWorkerHost key={host.key} binding={host.binding} origin={host.origin}/>:null}
  <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.button} onPress={()=>{void cancel.current?.();}}><Text style={styles.text}>Close</Text></Pressable>
 </View>;
}
const styles=StyleSheet.create({root:{flex:1,padding:12,backgroundColor:'#101318'},title:{color:'#fff',fontSize:18,fontWeight:'600'},note:{color:'#c2c8d0',fontSize:12,marginTop:8},marker:{color:'#9ca3af',fontSize:10,marginTop:12},button:{padding:12,marginTop:12},text:{color:'#fff'}});
