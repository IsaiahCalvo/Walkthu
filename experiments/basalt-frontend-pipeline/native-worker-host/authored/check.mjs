// SPDX-License-Identifier: MIT
import{createOriginalFlowBridgeBinding,createNativeFlowBridgeFactory}from'../bridge-factory.mjs';
export const MANIFEST='4fbd23a662210297a58bdf349e547d4d93a82cb2815223e71085c0ce40bed961';
export const initialAuthoredFlowState=()=>Object.freeze({protocol:'walkthu-authored-original-flow-selftest/v1',phase:'idle',reason:'not-started',currentCase:null,expectedFrames:4,completedFrames:0,casesCompleted:0,observations160First:null,observations160Second:null,observations240First:null,observations240Second:null,backendEmissions:0,consumedNs160First:null,consumedNs160Second:null,consumedNs240First:null,consumedNs240Second:null,frontendDisposals:0,backendDisposals:0,workerTerminationRequests:0,assetsStopped:0,maxJsHeartbeatGapMs:0,responsivenessRealm:'react-native-js',qualification:'authored-native-wire-software-only',numericalParity:'failed',geometricVerification:null,nativeQualified:false,metricPose:null});
export const authoredFlowMarker=state=>'WALKTHU_AUTHORED_ORIGINAL_FLOW_STATUS '+JSON.stringify(state);
/** One explicitly authored run. Each effect owns this object, never a dynamic global owner. */
export function createAuthoredOriginalFlowCheck({assetFactory,mountHost,unmountHost,createFixture,onChange=()=>{},context,nowMs=()=>performance.now(),capMs=45000,makeBinding=createOriginalFlowBridgeBinding,makeFactory=createNativeFlowBridgeFactory}){
 let state=initialAuthoredFlowState(),running=null,retiring=false,port=null,binding=null,input=null,leaseOwner=null,assetStart=null,closing=null,stopped=false,ordinal=0,lastNow=null,heartbeatMaximum=0;
 const now=()=>{const t=nowMs();if(!Number.isFinite(t)||t<0||lastNow!==null&&t<lastNow)throw Error('clock-reset');lastNow=t;return t;};
 const publish=patch=>{state=Object.freeze({...state,...patch,maxJsHeartbeatGapMs:heartbeatMaximum});try{onChange(state);}catch{}return state;};
 const ensure=()=>{if(retiring)throw Error('retired');};
 async function bounded(promise,ms,reason){const began=now();let timer;try{const out=await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(reason)),ms);})]);if(now()-began>=ms)throw Error(reason);return out;}finally{clearTimeout(timer);}}
 async function cleanup(){
  const ownedPort=port,ownedBinding=binding,ownedInput=input,owner=leaseOwner,starting=assetStart;port=null;binding=null;input=null;leaseOwner=null;assetStart=null;let failure=null;
  ownedInput?.close();
  try{if(ownedPort){const receipt=await bounded(ownedPort.dispose(),1000,'disposal-deadline');if(receipt.disposed!==true||receipt.frontendRetirement?.after!=='disposed'||receipt.hostRetirement?.afterState!=='disposed'||receipt.workerTerminationRequested!==true)throw Error('disposal-unconfirmed');publish({frontendDisposals:state.frontendDisposals+1,backendDisposals:state.backendDisposals+1,workerTerminationRequests:state.workerTerminationRequests+1});}}
  catch(error){failure=error;}
  finally{
   ownedBinding?.close('authored-original-flow-retired');
   try{if(ownedBinding&&ownedPort){const witness=await bounded(ownedBinding.retirement(),1000,'retirement-witness-deadline');if(witness.workerTerminationRequested!==true||witness.abiDisposalConfirmed!==true)throw Error('retirement-unconfirmed');}}catch(error){failure??=error;}
   unmountHost();
   try{if(starting)try{await bounded(starting,1000,'asset-start-retirement-deadline');}catch(error){void starting.then(()=>assetFactory.stop(owner)).catch(()=>{});throw error;}if(owner){const result=await bounded(assetFactory.stop(owner),1000,'asset-stop-deadline');if(result?.stopped!==true)throw Error('asset-stop-unconfirmed');stopped=true;publish({assetsStopped:state.assetsStopped+1});}}catch(error){failure??=error;}
  }
  if(failure)throw failure;
 }
 function retire(){if(closing)return closing;retiring=true;binding?.close('authored-original-flow-cancelled');closing=(async()=>{if(running)await running;else await cleanup();return{retired:true,assetsStopped:stopped};})();return closing;}
 function run(){if(running)throw Error('authored-run-once');running=(async()=>{
  const start=now();let previous=start,heartbeatSamples=0,pulse=setInterval(()=>{try{const t=now();heartbeatSamples++;heartbeatMaximum=Math.max(heartbeatMaximum,t-previous);previous=t;}catch{retiring=true;binding?.close('authored-clock-reset');}},20),whole=setTimeout(()=>{retiring=true;binding?.close('authored-whole-deadline');},capMs);
  try{
   for(const[width,height]of[[160,120],[240,240]]){
    ensure();const owner=context+'-case-'+(++ordinal);leaseOwner=owner;stopped=false;publish({phase:'starting-assets',reason:'authored-only',currentCase:width+'x'+height});assetStart=assetFactory.start(owner);const lease=await bounded(assetStart,5000,'assets-start-deadline');ensure();
    if(lease.status!=='available'||lease.owner!==owner||!lease.assetsVerified||lease.manifestSha256!==MANIFEST||lease.runtimeProtocol!=='walkthu-original-flow-native-worker-assets/v1'||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(lease.origin)||typeof lease.algorithmConfigText!=='string'||lease.nativeQualified!==false||lease.metricPose!==null)throw Error('new-assets-unavailable');
    const fixture=createFixture(lease.algorithmConfigText,width,height);input=fixture.input;ensure();let readyResolve,readyReject;const ready=new Promise((resolve,reject)=>{readyResolve=resolve;readyReject=reject;});binding=makeBinding({context:owner,onState:s=>{if(s.phase==='capable')readyResolve();else if(s.closed||s.phase==='closed')readyReject(Error('host-closed'));}});publish({phase:'waiting-host',reason:'real-new-asset-host'});mountHost({binding,origin:lease.origin});await bounded(ready,5000,'host-load-deadline');ensure();publish({phase:'initializing',reason:'real-frontend-and-backend'});port=await makeFactory(binding).create(fixture.profile);ensure();
    for(let index=0;index<2;index++){
     publish({phase:'processing',reason:'authored-packet'});const began=now();input.acceptImu(index===0?fixture.batchA:fixture.batchB);const frame=index===0?fixture.first:fixture.second,packet=input.prepareFrame(frame);const remaining=900-(now()-began);if(remaining<=0)throw Error('frame900');const result=await bounded(port.process(packet),remaining,'frame900');ensure();input.complete(result);
     if(result.sequence!==index||result.nativeQualified!==false||result.metricPose!==null||!Number.isSafeInteger(result.diagnostic?.observations)||result.diagnostic.observations!==(width===160?12:36)||typeof result.backend?.actualConsumedNs!=='string'||result.backend.conditionalCandidate!==null)throw Error('authored-output-unexpected');
     publish({completedFrames:state.completedFrames+1,backendEmissions:state.backendEmissions+1,[`observations${width}${index===0?'First':'Second'}`]:result.diagnostic.observations,[`consumedNs${width}${index===0?'First':'Second'}`]:result.backend.actualConsumedNs});
    }
    publish({phase:'retiring',reason:'actual-both-owner-disposal'});await cleanup();ensure();publish({casesCompleted:state.casesCompleted+1});
   }
   const t=now();heartbeatMaximum=Math.max(heartbeatMaximum,t-previous);publish({maxJsHeartbeatGapMs:heartbeatMaximum});if(heartbeatSamples<2)throw Error('heartbeat-insufficient-samples');if(state.maxJsHeartbeatGapMs>250)throw Error('react-native-js-heartbeat250');if(now()-start>=capMs)throw Error('whole-deadline');publish({phase:'completed',reason:'authored-software-only-no-position'});
  }catch(error){publish({phase:retiring?'cancelled':'failed',reason:['retired','clock-reset','new-assets-unavailable','host-load-deadline','host-closed','assets-start-deadline','frame900','react-native-js-heartbeat250','heartbeat-insufficient-samples','whole-deadline','disposal-unconfirmed','retirement-unconfirmed','asset-stop-unconfirmed'].includes(error.message)?error.message:'authored-runtime-failed'});}
  finally{clearInterval(pulse);clearTimeout(whole);try{await cleanup();}catch{publish({phase:'failed',reason:'cleanup-unconfirmed'});}return state;}
 })();return running;}
 return Object.freeze({run,retire,snapshot:()=>state});
}
