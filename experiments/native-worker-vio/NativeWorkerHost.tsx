import type { BasaltConditionalCandidate } from '../../packages/shared/src/indoor/basalt-provider-state';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import type { NativeCaptureFrame, NativeImuBatch, IndoorCaptureProcessor } from '../../apps/mobile/src/features/capture/indoor-capture-controller';
import { createNativeBridgeClient } from './bridge-client.mjs';
import type { NativeBridgeClient } from './bridge-client.mjs';
import { createNativeWorkerProcessor } from './processor.mjs';
import type { NativeWorkerState, NativeWorkerSourceEvidence } from './processor.mjs';
import type { NativeProfile } from './profile.mjs';

class NativeWorkerBoundary extends React.Component<{binding:NativeBridgeClient;children?:React.ReactNode},{failed:boolean}>{
 state={failed:false};
 static getDerivedStateFromError(){return{failed:true};}
 componentDidCatch(error:Error){this.props.binding.close('native-webview-native-view-unavailable:'+error.message.slice(0,128));}
 render(){return this.state.failed?null:this.props.children;}
}
let contextOrdinal=0;
function assetOrigin(value:string):string {
  const url=new URL(value);
  if (url.pathname!=='/' || url.search || url.hash || url.username || url.password ||
      !(url.protocol==='https:' || url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname))) throw new Error('trusted-static-worker-asset-origin-required');
  return url.origin;
}
/** Render only after explicit opt-in. Native availability is proven by real load/hello, not an npm table. */
export function NativeWorkerHost({binding,origin}:{binding:NativeBridgeClient;origin:string}) {
  const ref=useRef<WebView>(null), selected=assetOrigin(origin);
  useEffect(()=>{const view=ref.current;return()=>{binding.close('native-webview-unmounted');view?.stopLoading();};},[binding]);
  const failed=(reason:string)=>binding.close(reason);
  const loaded=()=>{
    if(binding.snapshot().phase!=='detached'){failed('native-webview-reload-requires-fresh-context');return;}
    void binding.attach(text=>{if(!ref.current)throw new Error('native-webview-ref-unavailable');ref.current.postMessage(text);}).catch(()=>{});
  };
  return <NativeWorkerBoundary binding={binding}><View pointerEvents="none" style={styles.container} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <WebView ref={ref} source={{uri:selected+'/native-worker.html'}} originWhitelist={[selected]}
      javaScriptEnabled domStorageEnabled={false} cacheEnabled={false} incognito
      sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} allowFileAccess={false}
      setSupportMultipleWindows={false} onLoadEnd={loaded}
      onShouldStartLoadWithRequest={request=>request.url===selected+'/native-worker.html'}
      onMessage={(event:WebViewMessageEvent)=>binding.receive(event.nativeEvent.data)}
      onError={()=>failed('native-webview-load-error')}
      onHttpError={()=>failed('native-webview-http-error')}
      onContentProcessDidTerminate={()=>failed('native-webview-content-process-terminated')}
      onRenderProcessGone={()=>failed('native-webview-render-process-gone')}
      style={styles.webview}/>
  </View></NativeWorkerBoundary>;
}
export function useNativeWorkerProcessor(options:{enabled:boolean;assetOrigin:string;
 deriveProfile(frame:NativeCaptureFrame,context:string):NativeProfile;onState?(state:NativeWorkerState):void;onCandidate?(candidate:BasaltConditionalCandidate|null,source:NativeWorkerSourceEvidence|null):void}) {
 const [generation,setGeneration]=useState(0),mounted=useRef(false),listener=useRef(options.onState),candidateListener=useRef(options.onCandidate);
 listener.current=options.onState;candidateListener.current=options.onCandidate;
 const selected=useMemo(()=>options.enabled?assetOrigin(options.assetOrigin):null,[options.enabled,options.assetOrigin]);
 const binding=useMemo(()=>{
  if(!options.enabled||!selected||!['android','ios'].includes(Platform.OS))return null;
  if(++contextOrdinal>Number.MAX_SAFE_INTEGER)throw new Error('native-webview-context-overflow');
  return createNativeBridgeClient({context:'native-vio-transport-'+contextOrdinal+'-'+generation});
 },[options.enabled,selected,generation]);
 const current=useRef(binding);current.current=binding;
 const supported=options.enabled&&['android','ios'].includes(Platform.OS);
 const processor=useMemo(()=>selected&&supported?createNativeWorkerProcessor<NativeCaptureFrame,NativeImuBatch>({
  getClient:()=>current.current,deriveProfile:frame=>options.deriveProfile(frame,current.current?.snapshot().context??'missing-context'),moduleUrl:selected+'/reactor.wasm',
  onState:state=>listener.current?.(state),onCandidate:(value,source)=>candidateListener.current?.(value,source),onReset:()=>{if(mounted.current)setGeneration(value=>value+1);}
 }):undefined,[selected,supported,options.deriveProfile]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;processor?.reset();};},[processor]);
 const admittedProcessor:IndoorCaptureProcessor|undefined=processor;
 return {processor:admittedProcessor,
  host:binding&&selected?<NativeWorkerHost key={binding.snapshot().context} binding={binding} origin={selected}/>:null,
  snapshot:()=>processor?.snapshot()??null};
}
const styles=StyleSheet.create({container:{position:'absolute',width:1,height:1,overflow:'hidden'},webview:{width:1,height:1,backgroundColor:'transparent'}});
