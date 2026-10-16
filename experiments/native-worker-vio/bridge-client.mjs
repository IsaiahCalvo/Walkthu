// Original MIT. React Native → WebView strings, receipt separate from actual worker completion.
import {copyData,text,freeze} from './data.mjs';
export function createNativeBridgeClient({context,nowMs=()=>performance.now(),onState=()=>{}}){
 text(context);let transport=null,pending=null,sequence=0,last=null,state='detached',closed=false;
 const clock=()=>{const n=nowMs();if(!Number.isFinite(n)||n<0||last!==null&&n<last)throw Error('native-webview-receipt-clock-reset');last=n;return n;};
 const observe=(phase,reason)=>{try{onState(freeze({phase,reason,context,nativeQualified:false,metricPose:null}));}catch{/* Optional UI observers do not own transport promises. */}};
 const update=(phase,reason)=>{state=phase;observe(phase,reason);};
 function close(reason='native-webview-closed'){
  if(closed)return;closed=true;state='closed';
  if(transport)try{transport(JSON.stringify({kind:'native-worker-retire/v1',context}));}catch{}
  if(pending){clearTimeout(pending.timer);pending.reject(Error(reason));pending=null;}transport=null;observe('closed',reason);
 }
 function request(action,payload){
  if(closed||pending||!transport)return Promise.reject(Error('native-webview-unavailable-or-busy'));
  let owned,sent;try{owned=copyData(payload,action==='process'?524288:262144);sent=clock();}catch(e){close(e.message);return Promise.reject(e);}
  return new Promise((resolve,reject)=>{const id=sequence++,allowance=action==='hello'||action==='init'?5000:1000;
   const packet={kind:'native-worker-request/v1',context,id,action,payload:owned},encoded=JSON.stringify(packet);
   if(new TextEncoder().encode(encoded).length>524288){close('native-webview-wire-cap');reject(Error('native-webview-wire-cap'));return;}
   if(clock()>=sent+allowance){close('native-webview-deadline-before-post');reject(Error('native-webview-deadline-before-post'));return;}
   const timer=setTimeout(()=>close('native-webview-timeout:'+action),allowance);
   pending={id,action,deadline:sent+allowance,received:false,timer,resolve,reject};
   try{transport(encoded);}catch(e){close('native-webview-delivery-unknown:'+String(e.message||e).slice(0,160));}
  });
 }
 function receive(raw){
  if(closed)return;
  try{
   if(typeof raw!=='string'||new TextEncoder().encode(raw).length>131072)throw Error('native-webview-response-cap');
   const v=copyData(JSON.parse(raw));if(!pending||v.context!==context||v.id!==pending.id)throw Error('native-webview-unmatched-response');
   if(clock()>=pending.deadline)throw Error('native-webview-late-response:'+pending.action);
   if(v.kind==='native-worker-receipt/v1'){
    if(pending.received||v.stage!=='transport-received')throw Error('native-webview-receipt-contract');pending.received=true;return;
   }
   if(v.kind!=='native-worker-result/v1'||!pending.received)throw Error('native-webview-result-without-receipt');
   if(v.error)throw Error('native-webview-host:'+String(v.error).slice(0,200));
   const item=pending;pending=null;clearTimeout(item.timer);item.resolve(copyData(v.result));
  }catch(e){close(e.message);}
 }
 return Object.freeze({receive,
  async attach(postText){if(state!=='detached'||typeof postText!=='function')throw Error('native-webview-new-context-required');transport=postText;update('connecting','real-capability-handshake');try{const r=await request('hello',{});if(r.supported!==true||r.nativeQualified!==false||r.metricPose!==null)throw Error('native-webview-runtime-unsupported');update('capable','runtime-api-only-not-kernel-or-source-proof');return r;}catch(e){close(e.message);throw e;}},
  async initialize(payload){if(state!=='capable')throw Error('native-webview-not-capable');update('initializing','real-current-model-startup');try{const r=await request('init',payload);if(r.ready!==true||r.nativeQualified!==false||r.metricPose!==null)throw Error('native-webview-kernel-init-contract');update('ready','actual-worker-kernel-ready-unqualified');return r;}catch(e){close(e.message);throw e;}},
  process(packet){if(state!=='ready')return Promise.reject(Error('native-webview-not-ready'));return request('process',packet);},
  async dispose(){try{if(state==='ready')return await request('dispose',{});}finally{close();}},close,
  snapshot:()=>freeze({phase:state,closed,context,transportReceipt:pending?.received??null,oneOutstanding:pending!==null,nativeQualified:false,metricPose:null})
 });
}
