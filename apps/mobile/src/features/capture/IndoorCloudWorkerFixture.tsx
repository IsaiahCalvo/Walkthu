// SPDX-License-Identifier: MIT
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {AppState,BackHandler,Platform,Pressable,StyleSheet,Text,View} from 'react-native';
import {getVioAssetFactory} from '../../../modules/walkthu-vio-assets';
import {NativeWorkerHost} from '../../../../../experiments/native-worker-vio/NativeWorkerHost';
import {createNativeBridgeClient} from '../../../../../experiments/native-worker-vio/bridge-client.mjs';
import type {NativeBridgeClient} from '../../../../../experiments/native-worker-vio/bridge-client.mjs';
import {authoredMarker,createAuthoredWorkerCheck,initialAuthoredState} from './authored-worker-fixture.mjs';
import type {AuthoredWorkerState} from './authored-worker-fixture.mjs';
let owners=0;
export type IndoorCloudWorkerFixtureProps={onClose():void;onResult?(state:AuthoredWorkerState):void};
const terminal=(phase:AuthoredWorkerState['phase'])=>['completed','failed','retired','unsupported'].includes(phase);
/** Separate user-selected, authored-packet check. Never mounts a camera or feeds a tracking engine. */
export function IndoorCloudWorkerFixture(props:IndoorCloudWorkerFixtureProps){
 const reactId=useId();
 const runId='authored-worker-'+reactId.replace(/[^a-zA-Z0-9:_-]/g,'_');
 const [state,setState]=useState<AuthoredWorkerState>(()=>initialAuthoredState(runId));
 const [host,setHost]=useState<{binding:NativeBridgeClient;origin:string}|null>(null);
 const latest=useRef(props);
 useLayoutEffect(()=>{latest.current=props;},[props]);
 const cancel=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  let live=true,check:ReturnType<typeof createAuthoredWorkerCheck>|null=null,client:NativeBridgeClient|null=null,stopPromise:Promise<unknown>|null=null;
  let current=initialAuthoredState(runId);
  if(++owners>Number.MAX_SAFE_INTEGER)throw Error('authored-owner-overflow');
  // Unique per effect lifetime: StrictMode cleanup cannot stop the next owner's lease.
  const owner='authored-worker-assets-'+runId+'-'+owners;
  let factory:ReturnType<typeof getVioAssetFactory>=null;
  const publish=(value:AuthoredWorkerState)=>{if(!live)return;current=value;setState(value);try{latest.current.onResult?.(value);}catch{}};
  const fail=(reason:string,phase:'failed'|'unsupported'='failed')=>publish({...current,phase,reason});
  const stop=()=>stopPromise??=Promise.resolve().then(()=>factory?.stop(owner));
  const started=performance.now(),deadline=started+20000;
  const halt=(notify=true)=>{
   if(!live)return;
   if(notify&&!terminal(current.phase))publish({...current,phase:'retired',reason:'retired'});
   live=false;clearTimeout(timer);void check?.retire();client?.close('authored-component-retired');void stop().catch(()=>{});
   if(notify)setHost(null);
  };
  cancel.current=()=>halt();
  const timer=setTimeout(()=>{
   if(!live||terminal(current.phase))return;
   // The whole UI deadline includes asset startup, unlike the inner Worker deadline.
   fail(check?'deadline':'assets-start-deadline');live=false;void check?.retire();client?.close('authored-whole-deadline');setHost(null);void stop().catch(()=>{});
  },20000);
  const app=AppState.addEventListener('change',value=>{if(value!=='active')halt();});
  const back=BackHandler.addEventListener('hardwareBackPress',()=>{halt();latest.current.onClose();return true;});
  const start=async()=>{
   try{
    if(Platform.OS!=='android'){await Promise.resolve();if(live)fail('platform-unsupported','unsupported');return;}
    try{factory=getVioAssetFactory();}catch{await Promise.resolve();if(live)fail('assets-module-failed');return;}
    if(!factory){await Promise.resolve();if(live)fail('assets-unavailable','unsupported');return;}
    const lease=await factory.start(owner);
    // A start may acquire its lease after cancellation's first stop. Stop it again.
    if(!live){void factory.stop(owner).catch(()=>{});return;}
    if(lease.owner===owner&&lease.status==='unavailable'){fail('assets-unavailable','unsupported');return;}
    if(lease.owner!==owner||lease.status!=='available'||lease.assetsVerified!==true||lease.nativeQualified!==false||lease.metricPose!==null||typeof lease.origin!=='string'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(lease.origin)||typeof lease.manifestSha256!=='string'||!/^[0-9a-f]{64}$/.test(lease.manifestSha256)||typeof lease.algorithmConfigText!=='string'||lease.algorithmConfigText.length>65536){fail('assets-metadata-invalid');return;}
    const remaining=Math.floor(deadline-performance.now());if(remaining<=0){fail('deadline');return;}
    client=createNativeBridgeClient({context:owner+'-webview'});
    check=createAuthoredWorkerCheck({client,origin:lease.origin,configText:lease.algorithmConfigText,runId,stopAssets:stop,onChange:publish,capMs:remaining});
    setHost({binding:client,origin:lease.origin});
    const result=await check.run();if(live)publish(result);
   }catch{if(live&&!terminal(current.phase))fail('assets-or-runtime-start-failed');}
   finally{if(live){clearTimeout(timer);if(current.phase!=='completed'){client?.close('authored-start-failed');void stop().catch(()=>{});}}}
  };
  void start();
  return()=>{halt(false);cancel.current=null;app.remove();back.remove();};
 },[runId]);
 return <View style={styles.root}>
  <Text style={styles.title}>Authored Worker check</Text>
  <Text style={styles.note}>Synthetic packets only · no camera or position</Text>
  <Text style={styles.note}>Frames completed {state.fulfilledFrames}/2 · {state.phase}</Text>
  <Text selectable testID="indoor-authored-worker-result" style={styles.marker}>{authoredMarker(state)}</Text>
  {host?<NativeWorkerHost binding={host.binding} origin={host.origin}/>:null}
  <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={()=>{cancel.current?.();latest.current.onClose();}} style={styles.button}><Text style={styles.text}>Close</Text></Pressable>
 </View>;
}
const styles=StyleSheet.create({root:{flex:1,padding:12,backgroundColor:'#101318'},title:{color:'#fff',fontSize:18,fontWeight:'600'},note:{color:'#c2c8d0',fontSize:12,marginTop:8},marker:{color:'#9ca3af',fontSize:10,marginTop:12},button:{padding:12,marginTop:12},text:{color:'#fff'}});
