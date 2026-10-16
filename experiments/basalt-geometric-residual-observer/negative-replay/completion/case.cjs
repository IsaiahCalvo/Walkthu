// MIT. Real native/WASM calls, original one-ACK causal sequencer, external rows.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Worker}=require('node:worker_threads');
const {readEvents}=require('../../../basalt-vio-reactor/inputs.cjs');
const {sequence}=require('../../../basalt-vio-reactor/sequence.cjs');
const {nativeTransport}=require('../native-transport.cjs');
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
async function wasmTransport(moduleFile,files,hostFile,timeoutMs){
  const source=fs.readFileSync(hostFile,'utf8');
  const code=`const {parentPort}=require('node:worker_threads');globalThis.self=globalThis;globalThis.postMessage=v=>parentPort.postMessage(v);\n`+source+`\nlet session;parentPort.on('message',async({id,kind,payload})=>{try{let result;if(kind==='init'){session=await WalkthuBasaltReactor.create(payload);result={ready:true};}else if(kind==='call'){result=session.call(payload);}else throw Error('kind');postMessage({id,result});}catch(e){postMessage({id,error:String(e.stack||e)});}});`;
  const worker=new Worker(code,{eval:true});let next=0,pending=null,failed=null,retired=false;
  const deadline=performance.now()+timeoutMs;let last=performance.now();
  const fail=error=>{failed??=error;if(pending){clearTimeout(pending.timer);pending.reject(failed);pending=null;}void worker.terminate();};
  worker.on('error',fail);worker.on('exit',code=>{if(!retired)fail(Error('unexpected-worker-exit:'+code));});
  worker.on('message',message=>{const now=performance.now();if(now<last||now>=deadline)return fail(Error('worker-case-deadline'));last=now;
    if(!pending||message.id!==pending.id)return fail(Error('unsolicited-worker-reply'));
    const current=pending;pending=null;clearTimeout(current.timer);message.error?current.reject(Error(message.error)):current.resolve(message.result);});
  function rpc(kind,payload){if(failed||retired||pending)return Promise.reject(failed??Error('closed/concurrent-worker-call'));
    const remaining=deadline-performance.now();if(remaining<=0){fail(Error('worker-case-deadline'));return Promise.reject(failed);}
    return new Promise((resolve,reject)=>{const id=++next,timer=setTimeout(()=>fail(Error('worker-case-deadline')),remaining);pending={id,timer,resolve,reject};worker.postMessage({id,kind,payload});});}
  try{await rpc('init',{module:fs.readFileSync(moduleFile).toString('base64'),files:{'calibration.json':fs.readFileSync(files.calibration,'utf8'),'config.json':fs.readFileSync(files.config,'utf8')}});}catch(e){retired=true;await worker.terminate();throw e;}
  return {send:command=>rpc('call',command),close:async()=>{retired=true;if(pending)fail(Error('close-with-pending'));await worker.terminate();}};
}
async function main(){
  const [runtime,fixture,artifact,calibration,config,output,host]=process.argv.slice(2);if(!['native','wasm'].includes(runtime))throw Error('runtime');
  const partial=output+'.progress.json',start=performance.now();let transport=null,count=0,error=null,summary=null;
  const progress=status=>fs.writeFileSync(partial,JSON.stringify({status,emitted_states:count,expected_queries:80,missing_queries:80-count,native_qualified_positions:0}));
  const descriptor=fs.openSync(output,'wx');progress('pending');
  try{
    const {metadata,events}=readEvents(fixture);transport=runtime==='native'?await nativeTransport(artifact,{calibration,config},output+'.native.log',50000):await wasmTransport(artifact,{calibration,config},host,50000);
    summary=await sequence(metadata,events,input=>transport.send(input),row=>{
      if(count>=80||row.native_qualified_position!==false)throw Error('emission-cap/authority');
      const bytes=Buffer.from(JSON.stringify(row)+'\n');if(fs.fstatSync(descriptor).size+bytes.length>32*1024*1024)throw Error('case-output-cap');
      fs.writeSync(descriptor,bytes);count++;progress('running');
    });
    if(count!==80)throw Error('coverage');
  }catch(e){error=String(e.stack||e);}
  finally{try{if(transport)await transport.close();}catch(e){error??=String(e.stack||e);}fs.closeSync(descriptor);progress(error?'failed':'passed');}
  fs.writeFileSync(output+'.case.json',JSON.stringify({status:error?'failed':'passed',runtime,emitted_states:count,expected_queries:80,missing_queries:80-count,error,summary,
    fixture_sha256:sha(fixture),artifact_sha256:sha(artifact),output_sha256:sha(output),output_bytes:fs.statSync(output).size,wall_ms:performance.now()-start,native_qualified_positions:0},null,2));
  if(error)throw Error('case-failed; external receipt retains exact reason');
}
main().catch(error=>{console.error(String(error.stack||error));process.exitCode=1;});
