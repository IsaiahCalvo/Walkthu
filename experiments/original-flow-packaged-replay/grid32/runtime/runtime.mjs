// SPDX-License-Identifier: MIT
// Explicit provided-rig role only; Android model/clock admission is never bypassed.
import{ARTIFACTS,AUTHORITY,PROFILE,TRANSPORT,boundedData}from'./contract.mjs';
import{PROGRESS}from'./telemetry.mjs';
import{loadPinnedModule}from'../../../basalt-frontend-pipeline/worker-source-v3/module-loader.mjs';
import{createResearchJournal}from'../../../basalt-frontend-pipeline/worker-source-v3/journal.mjs';
import{createPublicFlowPipeline}from'./pipeline.mjs';
function gray8(encoded){if(typeof encoded!=='string'||encoded.length!==76800||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw Error('public-gray8-base64-cap');const text=atob(encoded);if(text.length!==57600)throw Error('public-gray8-size');return Uint8Array.from(text,c=>c.charCodeAt(0));}
export function installPublicFlowWorker(scope,{filesSha256,frontendFilesSha256,ports,createPipeline=createPublicFlowPipeline,loadModule=loadPinnedModule,journalFactory=createResearchJournal,fetcher=fetch}){
 let session=null,journal=null,busy=false,retired=false,lastId=0,active=null;
 const trace=(stage,detail={})=>{if(!active)throw Error('public-trace-outside-rpc');if(active.events.length>=256)throw Error('public-trace-cap');const record={stage,...detail,monotonicMs:performance.now(),timeOrigin:performance.timeOrigin,realm:'provided-public-flow-worker'};active.events.push(record);if(active.progress<32)scope.postMessage({transport:TRANSPORT,id:active.id,status:'progress',progress:{protocol:PROGRESS,rpc:active.id,ordinal:active.progress++,stage:String(stage).replace(/[^a-z0-9-]/g,'-').slice(0,80),monotonicMs:record.monotonicMs,timeOrigin:record.timeOrigin,realm:record.realm}});};
 scope.onmessage=async({data})=>{
  const id=data?.id;if(busy||retired||data.transport!==TRANSPORT||!Number.isSafeInteger(id)||id!==lastId+1){retired=true;scope.postMessage({transport:TRANSPORT,id,status:'error',reason:'public-one-flight-or-scope'});return;}
  busy=true;lastId=id;active={id,events:[],progress:0};trace('rpc-begin',{action:data.action});
  try{
   let result,row=null;const action=data.action==='create'?'init':data.action==='process'?'frame':data.action;
   if(data.action==='create'){
    const profile=boundedData(data.profile,65536);if(session||profile.protocol!==PROFILE||profile.authority!==AUTHORITY||profile.resolution?.join()!=='240,240'||profile.cameraModel!=='ds'||profile.pixelTransform!=='native-floor-nearest-center-full512square-to240square'||JSON.stringify(profile.filesSha256)!==JSON.stringify(filesSha256))throw Error('explicit-provided-profile-required');
    const cal=JSON.parse(profile.files['calibration.json']);if(cal.value0?.intrinsics?.[0]?.camera_type!=='ds'||cal.value0.resolution?.[0]?.join()!=='240,240')throw Error('provided-DS-no-fallback');
    journal=journalFactory(profile.researchInbox,scope.location.origin,fetcher);
    const modules=await Promise.all(['frontend','backend'].map(key=>loadModule({url:scope.location.origin+'/'+key+'.wasm',origin:scope.location.origin,expectedBytes:ARTIFACTS[key].bytes,expectedSha256:ARTIFACTS[key].sha256,maximumMs:5000},s=>trace(key+'-'+s),fetcher)));
    session=await createPipeline({authority:AUTHORITY,files:profile.files,frontendFiles:profile.frontendFiles,frontendModule:modules[0],backendModule:modules[1]},ports,{...ARTIFACTS,lifecycleContract:'strict-leaf-eligible-sticky-v1',filesSha256,frontendFilesSha256},trace);
    result={ready:true,nativeQualified:false,numericalParity:'failed',geometricVerification:null};
   }else if(data.action==='process'){
    if(!session)throw Error('public-session-required');const packet=boundedData(data.packet,524288);if(packet.protocol!=='walkthu-provided-public-frame/v1'||Object.keys(packet).sort().join()!=='base64,header,protocol')throw Error('provided-public-frame-role');
    const actual=await session.process(packet.header,gray8(packet.base64));row=actual.externalOnly;
    result={sequence:actual.index,nativeQualified:false,metricPose:null,diagnostic:actual.diagnostic,backend:{actualConsumedNs:row.output?.consumed_imu_ns??null,availableSourceNs:row.input.available_source_ns,candidatePresent:row.provider.candidate!==null,providerState:row.provider.state,providerReason:row.provider.reason,resetRequired:row.provider.resetRequired??false}};
   }else if(data.action==='dispose'){if(!session)throw Error('public-session-required');result=await session.dispose();session=null;}
   else throw Error('public-worker-action');
   trace('rpc-end',{action:data.action});const completed=performance.now();scope.postMessage({transport:TRANSPORT,id,status:'ok',result:boundedData(result,131072)});
   await new Promise(resolve=>setTimeout(resolve,0));
   const footer=await journal.persist({transportVersion:'public-research-loopback-inbox-v2',id,action,index:row?.input.source_camera_index??null,authority:AUTHORITY,row,trace:active.events,traceDropped:0,workerCompletedMs:completed,workerTimeOrigin:performance.timeOrigin});
   scope.postMessage({transport:TRANSPORT,id,status:'durable',footer});if(data.action==='dispose'){retired=true;journal.close();}
  }catch(error){retired=true;let receipt=null;try{receipt=await session?.dispose();}catch{}session=null;journal?.close();scope.postMessage({transport:TRANSPORT,id,status:'error',reason:String(error.message).slice(0,256),disposalConfirmed:receipt?.disposed===true});}
  finally{active=null;busy=false;}
 };
 return Object.freeze({snapshot:()=>({busy,retired,lastId})});
}
