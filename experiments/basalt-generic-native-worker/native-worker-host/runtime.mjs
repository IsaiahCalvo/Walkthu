// SPDX-License-Identifier: MIT
import{TRANSPORT,boundedData}from'./contract.mjs';
import{ownReceivedWorkerPacket}from'./owned-worker-packet.mjs';
import{PROGRESS}from'./telemetry.mjs';
import{loadPinnedAsset}from'./load-asset.mjs';
/** Both actual factories/modules live only in this Worker. No TUM profile/files. */
export function installNativeFlowWorker(scope,{artifacts,createFactory,loadModule=loadPinnedAsset,fetcher=fetch}){
 let session=null,busy=false,retired=false,lastId=0;
 let activeRpc=0,ordinal=0;
 const trace=(stage,fields={})=>{if(fields.action&& !['camera','pump','init','dispose'].includes(fields.action))return;if(ordinal>=32)return;const safe=String(stage).replace(/[^a-z0-9-]/g,'-').slice(0,80);scope.postMessage({transport:TRANSPORT,id:activeRpc,status:'progress',progress:{protocol:PROGRESS,rpc:activeRpc,ordinal:ordinal++,stage:safe,monotonicMs:performance.now(),timeOrigin:performance.timeOrigin,realm:'generic-original-flow-native-worker'}});};
 scope.onmessage=async({data})=>{
  const id=data?.id;
  if(retired||busy||data?.transport!==TRANSPORT||!Number.isSafeInteger(id)||id!==lastId+1){retired=true;scope.postMessage({transport:TRANSPORT,id,status:'error',reason:'native-worker-one-flight-or-scope'});return;}
  busy=true;lastId=id;activeRpc=id;ordinal=0;const begin=performance.now();trace('worker-'+data.action+'-begin');
  try{
   let result;
   if(data.action==='create'){
    if(session)throw Error('fresh-native-worker-required');
    const profile=boundedData(data.profile,65536),origin=scope.location.origin;
    const[frontendModule,backendModule,backendHostBytes]=await Promise.all(['frontend','backend','backendHost'].map(key=>loadModule({url:origin+(key==='backendHost'?'/backend-host.js':'/'+key+'.wasm'),origin,expectedBytes:artifacts[key].bytes,expectedSha256:artifacts[key].sha256,maximumMs:5000},trace,fetcher)));
    const factory=createFactory({frontendModule,trace,readArtifact:async(id,kind)=>{if(id!=='basalt-generic-context-software321a/v1'||!['module','host'].includes(kind))throw Error('generic-local-asset-reader-key');return(kind==='module'?backendModule:backendHostBytes).slice();}});session=await factory.create(profile);result={ready:true,genericSoftwareContext:session.softwareContext,nativeQualified:false,numericalParity:'failed',geometricVerification:null};
   }else if(data.action==='process'){
    if(!session)throw Error('native-worker-not-ready');
    const actual=await session.process(ownReceivedWorkerPacket(data.packet));
    // Native controller independently validates raw input and consumed dependencies.
    // Full localOnly features/affines/diagnostics never cross this UI boundary.
    result=boundedData({sequence:actual.sequence,nativeQualified:actual.nativeQualified,metricPose:actual.metricPose,diagnostic:actual.diagnostic,backend:actual.backend?.genericSoftwareContext?actual.backend:{...actual.backend,genericSoftwareContext:session.softwareContext}},131072);
   }else if(data.action==='dispose'){
    if(!session)throw Error('native-worker-not-ready');result=await session.dispose();if(result?.disposed!==true)throw Error('native-worker-disposal-unconfirmed');session=null;retired=true;
   }else throw Error('native-worker-action');
   if(retired&&data.action!=='dispose')throw Error('native-worker-retired-during-work');
   trace('worker-'+data.action+'-complete');
   scope.postMessage({transport:TRANSPORT,id,status:'ok',result,workerTiming:{beginMs:begin,endMs:performance.now(),timeOrigin:performance.timeOrigin,realm:'generic-original-flow-native-worker'}});
  }catch(error){retired=true;let disposal=null;try{disposal=await session?.dispose();}catch{}session=null;scope.postMessage({transport:TRANSPORT,id,status:'error',reason:String(error.message).slice(0,256),disposalConfirmed:disposal?.disposed===true});}
  finally{busy=false;}
 };
 return Object.freeze({snapshot:()=>({busy,retired,lastId,sessionPresent:session!==null})});
}
