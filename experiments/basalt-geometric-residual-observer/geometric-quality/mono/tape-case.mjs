// MIT. Exact sealed ABI input replay; only actual new handles/request IDs differ.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {Worker} from 'node:worker_threads';
import {createRequire} from 'node:module';
import {pathToFileURL,fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {nativeTransport}=require('./native-transport.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const ns=v=>{if(typeof v!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(v)||BigInt(v)>9223372036854775807n)throw Error('exact-source-ns');return BigInt(v);};
export function tape(bytes,expectedSha,files){
  if(bytes.length>32*1024*1024||sha(bytes)!==expectedSha)throw Error('sealed-tape-hash/size');
  const lines=bytes.toString('utf8').split('\n');if(lines.pop()!=='')throw Error('incomplete-tape-line');
  if(lines.some(line=>Buffer.byteLength(line)>1024*1024))throw Error('bounded-tape-line');
  const rows=lines.map(JSON.parse),header=rows.shift(),footer=rows.pop();
  if(header?.kind!=='header'||header.format!=='walkthu-basalt-abi-tape-v1'||footer?.kind!=='footer'||footer.status!=='completed-offline-source-comparison'||footer.callCount!==rows.length||footer.internalHostDisposeIsNotWrapperCall!==true)throw Error('complete-tape-required');
  if(Object.keys(header.files).sort().join()!=='calibration.json,config.json')throw Error('tape-file-set');
  for(const key of ['calibration.json','config.json'])if(header.files[key]!==files[key]||sha(Buffer.from(files[key]))!==header.fileSha256[key])throw Error('tape-context-bytes');
  let created=false,finished=false,cameras=0,pending=false,last=-1n,imu=-1n;
  rows.forEach((row,i)=>{
    if(row.kind!=='call'||row.ordinal!==i||!row.input||typeof row.input!=='object')throw Error('exact-call-order');
    const x=row.input;if(finished)throw Error('call-after-finish');
    if(x.action==='create'){if(created||i!==0||x.mode!=='mono'||x.qualification!=='unqualified-source')throw Error('single-unqualified-create');created=true;}
    else if(!created)throw Error('call-before-create');
    else if(x.action==='imu'){if(pending||ns(x.source_ns)<=imu)throw Error('causal-IMU-order');imu=ns(x.source_ns);}
    else if(x.action==='camera'){const target=ns(x.source_ns);if(pending||target<=last||imu<=target||x.source_valid!==true||!Array.isArray(x.observations)||x.observations.length!==1)throw Error('exact-camera-availability');pending=true;last=target;cameras++;}
    else if(x.action==='pump'){if(!pending)throw Error('pump-without-camera');pending=false;}
    else if(x.action==='finish'){if(pending)throw Error('finish-with-pending');finished=true;}
    else throw Error('unexpected-tape-action');
  });
  if(!finished||pending||cameras!==601)throw Error('all601-required');return rows;
}
async function wasmTransport(moduleFile,files,hostFile,timeoutMs){
  const host=fs.readFileSync(hostFile,'utf8');
  const code=`const{parentPort}=require('node:worker_threads');globalThis.self=globalThis;globalThis.postMessage=v=>parentPort.postMessage(v);\n`+host+`\nlet session;parentPort.on('message',async({id,kind,payload})=>{try{let result;if(kind==='init'){session=await WalkthuBasaltReactor.create(payload);result={ready:true};}else if(kind==='call')result=session.call(payload);else throw Error('kind');postMessage({id,result});}catch(e){postMessage({id,error:String(e.stack||e)});}});`;
  const worker=new Worker(code,{eval:true});let next=0,pending=null,failed=null,retired=false;
  const deadline=performance.now()+timeoutMs;let last=performance.now();
  const fail=error=>{failed??=error;if(pending){clearTimeout(pending.timer);pending.reject(failed);pending=null;}void worker.terminate();};
  worker.on('error',fail);worker.on('exit',code=>{if(!retired)fail(Error('unexpected-worker-exit:'+code));});
  worker.on('message',message=>{const now=performance.now();if(now<last||now>=deadline)return fail(Error('worker-case-deadline'));last=now;
    if(!pending||message.id!==pending.id)return fail(Error('unsolicited-worker-reply'));
    const current=pending;pending=null;clearTimeout(current.timer);message.error?current.reject(Error(message.error)):current.resolve(message.result);});
  const rpc=(kind,payload)=>{
    if(failed||retired||pending)return Promise.reject(failed??Error('closed/concurrent-worker-call'));
    const left=deadline-performance.now();if(left<=0){fail(Error('worker-case-deadline'));return Promise.reject(failed);}
    return new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>fail(Error('worker-case-deadline')),left);pending={id,timer,resolve,reject};worker.postMessage({id,kind,payload});});
  };
  try{await rpc('init',{module:fs.readFileSync(moduleFile).toString('base64'),files});}
  catch(error){retired=true;await worker.terminate();throw error;}
  return {send:input=>rpc('call',input),close:async()=>{retired=true;if(pending)fail(Error('close-with-pending'));await worker.terminate();}};
}
export async function run(config){
  const start=performance.now(),summary={status:'pending',runtime:config.runtime,method:config.method,expected_queries:601,emitted:0,missing:601,provider_states:{},provider_candidates:0,native_qualified_positions:0,ground_truth_read:false};
  const progress=()=>fs.writeFileSync(config.output+'.progress.json',JSON.stringify(summary));progress();
  let transport=null,fd=null,handle=null,current=null,previousNs=-1n,lastImu=-1n,recent=[],failed=null,provider=null,finished=false;
  try{
    const files={'calibration.json':fs.readFileSync(config.calibration,'utf8'),'config.json':fs.readFileSync(config.config,'utf8')};
    const calls=tape(fs.readFileSync(config.tape),config.tapeSha256,files);
    if(sha(fs.readFileSync(config.artifact))!==config.artifactSha256||sha(fs.readFileSync(config.host))!==config.hostSha256||sha(fs.readFileSync(config.provider))!==config.providerSha256)throw Error('actual-artifact/host/provider-changed');
    const {createBasaltProviderState}=await import(pathToFileURL(config.provider).href);
    fd=fs.openSync(config.output,'wx');
    transport=config.runtime==='native'?await nativeTransport(config.artifact,{calibration:config.calibration,config:config.config},config.output+'.native.log',240000):await wasmTransport(config.artifact,files,config.host,240000);
    const ownerToken=config.ownerToken;
    for(const row of calls){
      const original=row.input,x={...original};
      delete x.request_id;
      if(x.action!=='create')x.handle=handle;
      const output=await transport.send(x);
      if(x.action==='create'){
        if(output.status!=='created'||!Number.isSafeInteger(output.handle)||output.handle===0)throw Error('actual-new-engine-required');handle=output.handle;
        const scope={sourceClock:x.source_clock,clockEpoch:x.clock_epoch,frameEpoch:x.frame_epoch,worldEpoch:'basalt-frontend-first-origin-'+config.method,reactorHandle:handle,artifactSha256:config.artifactSha256};
        provider=createBasaltProviderState(scope,{profileId:'provided-room1-DS320x240-INTER_AREA',profileRestartKey:'provided-calib:'+sha(Buffer.from(files['calibration.json']))+':config:'+sha(Buffer.from(files['config.json'])),lineagePolicy:'rolling-four-mature-sets-v1',allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true});
        summary.owner={owner_token:ownerToken,source_clock:x.source_clock,clock_epoch:x.clock_epoch,frame_epoch:x.frame_epoch,
          local_instance_epoch:'1',diagnostic_owner_epoch:'1',reactor_handle:handle,restart_key:x.frame_epoch+':'+handle};
        progress();
      }else if(x.action==='imu'){
        if(output.status!=='accepted-imu')throw Error('actual-IMU-rejected');lastImu=ns(x.source_ns);recent.push(x.source_ns);if(recent.length>64)recent.shift();
      }else if(x.action==='camera'){
        if(output.status!=='accepted-camera')throw Error('actual-camera-rejected');
        const target=ns(x.source_ns),lookahead=recent.find(v=>ns(v)>target);if(!lookahead||ns(lookahead)>lastImu||target<=previousNs)throw Error('independent-lookahead/current-order');
        current={owner_token:ownerToken,target_ns:x.source_ns,capture_id:x.capture_id,capture_sequence:summary.emitted,consumed_raw_imu_ns:lookahead,
          source_clock:x.source_clock,clock_epoch:x.clock_epoch,frame_epoch:x.frame_epoch,camera_keys:x.observations.map(keys=>keys.map(key=>key[0]))};
      }else if(x.action==='pump'){
        const diagnostic=output.diagnostic_output;
        if(output.status!=='emitted'||!current||!diagnostic||diagnostic.finite!==true||diagnostic.revision!==0||diagnostic.native_qualified_position!==false||output.native_qualified_position!==false||output.metric_pose!==null||output.consumed_imu_ns!==current.consumed_raw_imu_ns||diagnostic.target_ns!==current.target_ns||diagnostic.capture_id!==current.capture_id||ns(diagnostic.maximum_consumed_imu_gap_ns)>20000000n||ns(output.consumed_imu_ns)-ns(current.target_ns)>10000000n)throw Error('actual-emission-current-clock/authority');
        const state=provider.accept({diagnosticOutput:diagnostic,expectedCaptureId:current.capture_id,expectedTargetNs:current.target_ns});
        summary.provider_states[state.state]=(summary.provider_states[state.state]??0)+1;summary.provider_candidates+=Number(!!state.candidate);
        const bytes=Buffer.from(JSON.stringify({current,output:diagnostic,provider:state})+'\n');
        if(bytes.length>2*1024*1024||fs.fstatSync(fd).size+bytes.length>=512*1024*1024)throw Error('bounded-external-output');
        if(fs.writeSync(fd,bytes)!==bytes.length)throw Error('short-output-write');
        previousNs=ns(current.target_ns);current=null;summary.emitted++;summary.missing=601-summary.emitted;progress();
      }else if(x.action==='finish'){
        if(output.status!=='finished')throw Error('actual-finish-required');finished=true;
      }
    }
    if(summary.emitted!==601||!finished)throw Error('full-coverage-required');
  }catch(error){failed=String(error.stack||error);}
  finally{
    try{if(transport)await transport.close();}catch(error){failed??=String(error.stack||error);}
    if(fd!==null)fs.closeSync(fd);
    summary.status=failed?'failed':'passed';summary.error=failed;summary.wall_ms=performance.now()-start;
    if(fs.existsSync(config.output)){summary.output_bytes=fs.statSync(config.output).size;summary.output_sha256=sha(fs.readFileSync(config.output));}
    fs.writeFileSync(config.output+'.case.json',JSON.stringify(summary,null,2)+'\n');progress();
  }
  return summary;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const config=JSON.parse(fs.readFileSync(process.argv[2]));const result=await run(config);
  console.log(JSON.stringify(result));process.exitCode=result.status==='passed'?0:1;
}
