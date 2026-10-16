// MIT. Exact original algorithms; versioned public-research durable-inbox transport.
import{loadPinnedModule}from'./module-loader.mjs';
import{createPublicFlowPipeline}from'./pipeline.mjs';
import{createResearchJournal}from'./journal.mjs';
import{fetchSourcePacket}from'./source-packet.mjs';
export function installFlowWorker(scope,{artifacts,files,ports,createPipeline=createPublicFlowPipeline,fetcher=fetch,journalFactory=createResearchJournal}){
 let pipeline=null,journal=null,busy=false,retired=false,initialized=false,lastId=0,activeTrace=null;
 const routeTrace=(stage,detail={})=>{if(!activeTrace)throw Error('trace-outside-owned-rpc');activeTrace(stage,detail);};
 scope.onmessage=async({data})=>{
  const id=data?.id;const events=[];let dropped=0;
  const trace=(stage,detail={})=>{if(events.length>=256){dropped++;return;}events.push({stage,...detail,monotonicMs:performance.now(),timeOrigin:performance.timeOrigin,realm:'original-flow-persistent-worker'});};
  if(busy||retired||!Number.isSafeInteger(id)||id<=lastId){retired=true;scope.postMessage({id,kind:'error',status:'error',reason:'one-flight-retired-or-id-order'});return;}
  busy=true;lastId=id;activeTrace=trace;trace('rpc-begin',{action:data.action});
  try{
   let result,row=null;
   if(data.action==='init'){
    if(initialized||pipeline)throw Error('fresh-worker-only');journal=journalFactory(data.researchInbox,scope.location.origin,fetcher);
    const origin=scope.location.origin;
    const[frontendModule,backendModule]=await Promise.all(['frontend','backend'].map(key=>loadPinnedModule({url:origin+'/'+key+'.wasm',origin,expectedBytes:artifacts[key].bytes,expectedSha256:artifacts[key].sha256,maximumMs:5000},stage=>routeTrace(key+'-'+stage),fetcher)));
    pipeline=await createPipeline({authority:'provided-TUMVI-room1-calibration-no-phone-authority',files,frontendModule,backendModule},ports,artifacts,routeTrace);
    initialized=true;result={ready:true,frontend:artifacts.frontend.sha256,backend:artifacts.backend.sha256,nativeQualified:false};
   }else if(data.action==='frame'){
    if(!initialized||!pipeline||data.header!==undefined||data.pixels!==undefined)throw Error('bounded-ready-source-reference');
    const{header,pixels}=await fetchSourcePacket(data.source,scope.location.origin,routeTrace,fetcher);
    const actual=await pipeline.process(header,pixels);row=actual.externalOnly;
    result={status:actual.status,index:actual.index,diagnostic:actual.diagnostic,candidate:row.provider.candidate??null};
   }else if(data.action==='dispose'){
    if(!pipeline)throw Error('no-active-pipeline');result=pipeline.dispose();pipeline=null;
   }else throw Error('fixed-worker-action');
   trace('rpc-end',{action:data.action});if(dropped)throw Error('trace-cap');if(retired)throw Error('retired-during-operation');
   if(new TextEncoder().encode(JSON.stringify(result)).length>16384)throw Error('bounded-parent-completion');
   const completedMs=performance.now();
   // Product completion first. Bulk rows never enter page/Playwright serialization.
   scope.postMessage({id,kind:'complete',status:'ok',result,workerCompletedMs:completedMs,workerTimeOrigin:performance.timeOrigin});
   // Yield after real product completion before research-only serialization.
   await new Promise(resolve=>setTimeout(resolve,0));
   const footer=await journal.persist({transportVersion:'public-research-loopback-inbox-v2',id,action:data.action,index:row?.input.source_camera_index??null,authority:'provided-TUMVI-room1-calibration-no-phone-authority',row,trace:events,traceDropped:dropped,workerCompletedMs:completedMs,workerTimeOrigin:performance.timeOrigin});
   if(retired)throw Error('retired-before-durable-footer');
   if(data.action==='dispose')retired=true;
   // Handler finally releases busy before another Worker event can execute.
   scope.postMessage({id,kind:'durable',status:'ok',footer});
  }catch(error){retired=true;journal?.close();let retirement=null;try{retirement=pipeline?.dispose();}catch{}pipeline=null;trace('rpc-error',{action:data.action});scope.postMessage({id,kind:'error',status:'error',reason:String(error.message).slice(0,256),retirement,traceSummary:{retainedEvents:events.length,droppedEvents:dropped,fullTailDurable:false,lastStage:events.at(-1)?.stage??null}});}
  finally{activeTrace=null;busy=false;}
 };
 return Object.freeze({snapshot:()=>({busy,retired,initialized,lastId,traceOwnerActive:activeTrace!==null})});
}
