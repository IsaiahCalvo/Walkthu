// MIT. One persistent real frontend/backend pair; no sensor or native-clock authority.
import{loadPinnedModule}from'./module-loader.mjs';
import{createPublicFlowPipeline}from'./pipeline.mjs';
export function installFlowWorker(scope,{artifacts,files,ports,createPipeline=createPublicFlowPipeline,fetcher=fetch}){
 let pipeline=null,busy=false,retired=false,initialized=false,lastId=0;
 const send=value=>scope.postMessage(value);
 scope.onmessage=async({data})=>{
  const id=data?.id;let events=[],dropped=0;
  const trace=(stage,detail={})=>{if(events.length>=256){dropped++;return;}events.push({stage,...detail,monotonicMs:performance.now(),realm:'original-flow-persistent-worker'});};
  // Reentrancy is terminal; the owner must terminate this Worker rather than queue inputs.
  if(busy||retired||!Number.isSafeInteger(id)||id<=lastId){retired=true;send({id,status:'error',reason:'one-flight-retired-or-id-order'});return;}
  busy=true;lastId=id;trace('rpc-begin',{action:data.action});
  try{
   let result;
   if(data.action==='init'){
    if(initialized||pipeline)throw Error('fresh-worker-only');
    const origin=scope.location.origin;
    const [frontendModule,backendModule]=await Promise.all(['frontend','backend'].map(async key=>loadPinnedModule({url:origin+'/'+key+'.wasm',origin,expectedBytes:artifacts[key].bytes,expectedSha256:artifacts[key].sha256,maximumMs:5000},stage=>trace(key+'-'+stage),fetcher)));
    pipeline=await createPipeline({authority:'provided-TUMVI-room1-calibration-no-phone-authority',files,frontendModule,backendModule},ports,artifacts,trace);
    initialized=true;result={ready:true,frontend:artifacts.frontend.sha256,backend:artifacts.backend.sha256,nativeQualified:false};
   }else if(data.action==='frame'){
    if(!initialized||!pipeline||!(data.pixels instanceof ArrayBuffer)||data.pixels.byteLength!==76800||new TextEncoder().encode(JSON.stringify(data.header)).byteLength>16384)throw Error('bounded-ready-frame');
    result=await pipeline.process(data.header,new Uint8Array(data.pixels));
   }else if(data.action==='dispose'){
    if(!pipeline)throw Error('no-active-pipeline');result=pipeline.dispose();retired=true;pipeline=null;
   }else throw Error('fixed-worker-action');
   trace('rpc-end',{action:data.action});if(dropped)throw Error('trace-cap');
   // Completion, stage evidence and its bounded diagnostic row are one result. Parent
   // persists this response before ACKing the producer; no per-stage IPC callbacks.
   if(retired&&data.action!=='dispose')throw Error('retired-during-operation');
   send({id,status:'ok',result,trace:events,traceDropped:dropped});
  }catch(error){retired=true;let retirement=null;try{retirement=pipeline?.dispose();}catch{}pipeline=null;trace('rpc-error',{action:data.action});send({id,status:'error',reason:String(error.message).slice(0,256),retirement,trace:events,traceDropped:dropped});}
  finally{busy=false;}
 };
 return Object.freeze({snapshot:()=>({busy,retired,initialized,lastId})});
}
