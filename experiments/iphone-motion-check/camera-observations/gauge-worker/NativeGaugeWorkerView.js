import React, {useEffect,useMemo,useState} from 'react';
import {StyleSheet} from 'react-native';
import {createGaugeWorkerHtml,workerInjection} from './html.mjs';
import {createWorkerViewLease} from './view-lifetime.mjs';
import {createWorkerBoundary} from './view-boundary.mjs';
const WorkerBoundary=createWorkerBoundary(React);

/** Some Go Android experiences lack the enforcing native module. Resolve it
 * only after opt-in, catching absence before it can affect motion recording.
 */
export function NativeGaugeWorkerView({bridge,transport}){
 const [native,setNative]=useState(null);
 const source=useMemo(()=>({html:createGaugeWorkerHtml(bridge.channel),baseUrl:'about:blank'}),[bridge]);
 useEffect(()=>{
  const lease=createWorkerViewLease(bridge,transport,workerInjection);
  try{const component=require('react-native-webview').WebView;if(!component)throw Error('missing-worker-view');setNative({Component:component,lease});}
  catch{bridge.workerFailed();}
  return()=>lease.close();
 },[bridge,transport]);
 if(!native)return null;
 const{Component,lease}=native;
 return <WorkerBoundary key={bridge.channel} onFailure={lease.onFailure}><Component ref={lease.bindView} style={styles.hidden} source={source} originWhitelist={['about:blank']}
  onMessage={lease.onMessage} onError={lease.onFailure} onHttpError={lease.onFailure}
  onContentProcessDidTerminate={lease.onFailure} onRenderProcessGone={lease.onFailure} onOpenWindow={lease.onFailure}
  onShouldStartLoadWithRequest={lease.allowNavigation}
  javaScriptEnabled domStorageEnabled={false} sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false}
  allowFileAccess={false} allowUniversalAccessFromFileURLs={false} javaScriptCanOpenWindowsAutomatically={false}
  setSupportMultipleWindows={false} webviewDebuggingEnabled={false} scrollEnabled={false}
  accessible={false} importantForAccessibility="no-hide-descendants" /></WorkerBoundary>;
}
const styles=StyleSheet.create({hidden:{position:'absolute',width:1,height:1,opacity:0.01,left:0,top:0}});
