import React, {useEffect,useMemo,useRef,useState} from 'react';
import {StyleSheet} from 'react-native';
import {createGaugeWorkerHtml,workerInjection} from './html.mjs';

/** Native module resolution is optional and guarded: some Go Android experiences
 * do not expose RNCWebViewModule. Missing native support cannot stop motion logs.
 */
export function NativeGaugeWorkerView({bridge,transport}){
 const [WebView,setWebView]=useState(null),mounted=useRef(true),view=useRef(null);
 const source=useMemo(()=>({html:createGaugeWorkerHtml(bridge.channel),baseUrl:'about:blank'}),[bridge]);
 useEffect(()=>{
  mounted.current=true;
  try{const component=require('react-native-webview').WebView;if(!component)throw Error('missing-worker-view');setWebView(()=>component);}
  catch{bridge.workerFailed();}
  const deliver=message=>{if(!mounted.current||!view.current)throw Error('worker-host-unavailable');view.current.injectJavaScript(workerInjection(message));};
  transport.current=deliver;
  return()=>{mounted.current=false;if(transport.current===deliver)transport.current=null;bridge.dispose();};
 },[bridge,transport]);
 if(!WebView)return null;
 return <WebView ref={view} style={styles.hidden} source={source} originWhitelist={['about:blank']}
  onMessage={event=>{if(mounted.current)bridge.receive(event.nativeEvent.data);}}
  onError={()=>bridge.workerFailed()} onHttpError={()=>bridge.workerFailed()}
  onContentProcessDidTerminate={()=>bridge.workerFailed()} onRenderProcessGone={()=>bridge.workerFailed()}
  onShouldStartLoadWithRequest={request=>request.url==='about:blank'}
  javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
  allowFileAccess={false} allowUniversalAccessFromFileURLs={false} javaScriptCanOpenWindowsAutomatically={false}
  setSupportMultipleWindows={false} webviewDebuggingEnabled={false} scrollEnabled={false}
  accessible={false} importantForAccessibility="no-hide-descendants" />;
}
const styles=StyleSheet.create({hidden:{position:'absolute',width:1,height:1,opacity:0.01,left:0,top:0}});
