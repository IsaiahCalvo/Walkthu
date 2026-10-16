// SPDX-License-Identifier: MIT
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AppState,BackHandler,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {getGenericFlowAssetFactory} from '../../../modules/walkthu-vio-assets/generic-flow';
import {NativeWorkerHost} from '../../../../../experiments/native-worker-vio/NativeWorkerHost';
import type {OriginalFlowBridgeBinding} from '../../../../../experiments/basalt-generic-native-worker/native-worker-host/bridge-factory.mjs';
import {createAuthoredGenericFlowCase} from './authored-generic-flow-fixture.mjs';
import {authoredGenericFlowMarker,createAuthoredGenericFlowCheck,initialAuthoredGenericFlowState} from './authored-generic-flow-check.mjs';
import type {AuthoredGenericFlowState} from './authored-generic-flow-check.mjs';
let owners=0;
/** Explicit synthetic route. No capture view, permission, acquired provider or event sink. */
export function AuthoredGenericFlowSelfTest(props:{onClose():void;onResult?(state:AuthoredGenericFlowState):void}){
 const [state,setState]=useState(initialAuthoredGenericFlowState),[host,setHost]=useState<{key:string;binding:OriginalFlowBridgeBinding;origin:string}|null>(null);
 const latest=useRef(props),pendingRetirement=useRef<Promise<unknown>>(Promise.resolve()),cancel=useRef<(()=>Promise<unknown>)|null>(null);
 useLayoutEffect(()=>{latest.current=props;},[props]);
 useEffect(()=>{
  if(++owners>Number.MAX_SAFE_INTEGER)throw Error('authored-flow-owner-overflow');
  const context='authored-generic-flow-'+owners,previous=pendingRetirement.current;let live=true,cancelled=false,check:ReturnType<typeof createAuthoredGenericFlowCheck>|null=null;
  const publish=(value:AuthoredGenericFlowState)=>{if(!live)return;setState(value);try{latest.current.onResult?.(value);}catch{}};
  const close=async()=>{cancelled=true;if(!check&&live)publish({...initialAuthoredGenericFlowState(),phase:'cancelled',reason:'retired-before-start'});await check?.retire();};const exit=async()=>{await close();if(live)latest.current.onClose();};cancel.current=exit;
  const start=async()=>{
   try{
    await previous;if(!live||cancelled)return;if(AppState.currentState!=='active'){publish({...initialAuthoredGenericFlowState(),phase:'cancelled',reason:'app-not-active'});return;}
    if(Platform.OS!=='android'){publish({...initialAuthoredGenericFlowState(),phase:'failed',reason:'android-new-assets-required'});return;}
    const assetFactory=getGenericFlowAssetFactory();if(!assetFactory){publish({...initialAuthoredGenericFlowState(),phase:'failed',reason:'generic-flow-assets-unavailable'});return;}
    check=createAuthoredGenericFlowCheck({assetFactory,context,createFixture:createAuthoredGenericFlowCase,onChange:publish,mountHost:value=>{if(live)setHost({key:context,...value});},unmountHost:()=>setHost(current=>current?.key===context?null:current)});
    await check.run();
   }catch{if(live)publish({...initialAuthoredGenericFlowState(),phase:'failed',reason:'authored-owner-start-or-retirement-failed'});}
  };
  const halt=()=>{const done=close();pendingRetirement.current=done;void done.catch(()=>{});return done;};
  const app=AppState.addEventListener('change',value=>{if(value!=='active')void halt();});
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(!live)return false;void exit();return true;});
  void start();return()=>{live=false;void halt();if(cancel.current===exit)cancel.current=null;app.remove();back.remove();};
 },[]);
 return <View style={styles.root}>
  <Text style={styles.title}>Authored generic Worker check</Text>
  <Text style={styles.note}>Synthetic native-wire packets only · no camera, acquired calibration or position</Text>
  <Text style={styles.note}>Actual module frames {state.completedFrames}/4 · {state.phase}</Text>
  <Text accessible testID="indoor-authored-generic-flow-result" accessibilityLabel={authoredGenericFlowMarker(state)} style={styles.marker}>{authoredGenericFlowMarker(state)}</Text>
  {host?<NativeWorkerHost key={host.key} binding={host.binding} origin={host.origin}/>:null}
  <Pressable accessibilityRole="button" accessibilityLabel="Close" style={styles.button} onPress={()=>{void cancel.current?.();}}><Text style={styles.text}>Close</Text></Pressable>
 </View>;
}
const styles=StyleSheet.create({root:{flex:1,padding:12,backgroundColor:'#101318'},title:{color:'#fff',fontSize:18,fontWeight:'600'},note:{color:'#c2c8d0',fontSize:12,marginTop:8},marker:{color:'#9ca3af',fontSize:10,marginTop:12},button:{padding:12,marginTop:12},text:{color:'#fff'}});
