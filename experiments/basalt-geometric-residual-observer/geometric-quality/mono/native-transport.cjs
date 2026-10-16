// Derived from original MIT bounded transport; only module location and log cap differ.
// Original MIT. Interactive real C ABI process, one command/ACK at a time.
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
function nativeTerminalEvidence(stderr,code,signal) {
  const match=stderr.match(/terminate called after throwing an instance of 'std::runtime_error'\r?\n\s*what\(\):\s*(vector-shape|exact-int32-id)\s*(?:\r?\n|$)/);
  return {exit_code:code,signal,runtime_error_reason:match?.[1]??null};
}
function expectedNativeRejection(error,name) {
  const reason={'invalid-gyro-shape':'vector-shape','fractional-feature-id':'exact-int32-id'}[name];
  return !!reason&&error?.nativeTerminal?.exit_code===null&&error.nativeTerminal.signal==='SIGABRT'&&error.nativeTerminal.runtime_error_reason===reason;
}
async function nativeTransport(binary,files,logFile,timeoutMs) {
  const {validatePacket}=await import(pathToFileURL(require('node:path').resolve(__dirname,'../../../basalt-incremental-support/client.mjs')).href);
  const child=spawn(binary,[files.calibration,files.config],{stdio:['pipe','pipe','pipe']});
  const log=fs.createWriteStream(logFile,{flags:'wx'});
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let next=0n,pending=null,terminal=null,text='',stderr='',bytes=0,handle=null,lastEpoch=null,epoch=null,closed=false;
  const deadline=performance.now()+timeoutMs;
  let resolveExit;const exited=new Promise(resolve=>{resolveExit=resolve;});
  function fail(error) {
    if(!terminal)terminal=error;
    if(pending){clearTimeout(pending.timer);pending.reject(error);pending=null;}
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL');
  }
  child.on('error',fail);
  // Wait for stdio close: stderr proving the exact expected throw can arrive
  // after the exit event. An arbitrary crash or exit-before-ACK is not rejection.
  child.on('close',(code,signal)=>{
    if(pending||(!closed&&(code!==0||signal))) {
      const error=Error('native-terminal:'+String(signal??code));
      error.nativeTerminal=nativeTerminalEvidence(stderr,code,signal);fail(error);
    }
    resolveExit({code,signal});
  });
  child.stdin.on('error',error=>{if(!closed)fail(Error('native-input-pipe-failed:'+error.message));});
  const immutable=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))immutable(child);Object.freeze(value);}return value;};
  function diagnostic(value,input) {
    if(performance.now()>=deadline)throw Error('native-case-deadline-before-ACK');
    if(value.request_id!==input.request_id)throw Error('stale-native-response');
    if(value.native_qualified_position!==false||value.metric_pose!==null||value.walking_heading!==null||value.physical_floor!==null)throw Error('native-response-promoted-physical-pose');
    if(value.status==='created'){handle=value.handle;epoch=null;}
    if(value.diagnostic_output) {
      const actual=validatePacket(value.diagnostic_output.source_support_observer,value.diagnostic_output,handle);
      if(actual!==null) {
        if(epoch===null&&lastEpoch!==null&&BigInt(actual)<=BigInt(lastEpoch))throw Error('native-reused-observer-epoch');
        if(epoch!==null&&epoch!==actual)throw Error('native-observer-epoch-changed');
        epoch=actual;lastEpoch=actual;
      }
    }
    if(value.status==='destroyed'){handle=null;epoch=null;}
  }
  child.stdout.on('data',chunk=>{
    try {
      bytes+=chunk.length;if(bytes>512*1024*1024)throw Error('native-stdout-cap');
      text+=decoder.decode(chunk,{stream:true});
      if(Buffer.byteLength(text)>2*1024*1024)throw Error('native-line-cap');
      while(text.includes('\n')) {
        const index=text.indexOf('\n'),line=text.slice(0,index);text=text.slice(index+1);
        // Full emitted responses are retained once in the external JSONL;
        // initialization/debug lines and stderr stay in the native log.
        if(!line.startsWith('WALKTHU_RESPONSE ')){log.write(line+'\n');continue;}
        if(!pending)throw Error('unexpected-native-response');
        const value=JSON.parse(line.slice('WALKTHU_RESPONSE '.length)),current=pending;
        diagnostic(value,current.input);pending=null;clearTimeout(current.timer);current.resolve(immutable(value));
      }
    }catch(error){fail(error);}
  });
  log.on('drain',()=>child.stdout.resume());log.on('error',fail);
  child.stderr.on('data',chunk=>{
    bytes+=chunk.length;if(bytes>512*1024*1024)return fail(Error('native-runtime-log-cap'));
    if(Buffer.byteLength(stderr)+chunk.length>1024*1024)return fail(Error('native-stderr-evidence-cap'));
    stderr+=chunk.toString('utf8');
    log.write(chunk);
  });
  return {
    send(input) {
      if(terminal)return Promise.reject(terminal);
      if(closed||pending)return Promise.reject(Error('closed-or-concurrent-native-command'));
      const remaining=deadline-performance.now();if(remaining<=0){fail(Error('native-case-timeout'));return Promise.reject(terminal);}
      const command={...input,request_id:(next++).toString()},line=JSON.stringify(command)+'\n';
      if(Buffer.byteLength(line)>1024*1024)return Promise.reject(Error('native-command-cap'));
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>fail(Error('native-case-timeout')),remaining);
        pending={input:command,resolve,reject,timer};child.stdin.write(line,error=>{if(error)fail(error);});
      });
    },
    async close() {
      closed=true;if(pending)fail(Error('native-close-with-pending'));
      child.stdin.end();const timer=setTimeout(()=>child.kill('SIGKILL'),500);
      let exit;try{exit=await exited;}finally{clearTimeout(timer);log.end();}
      await new Promise(resolve=>{if(log.closed)resolve();else log.once('close',resolve);});
      if(exit.code!==0||exit.signal)throw Error('native-close-terminal:'+String(exit.signal??exit.code));
    }
  };
}
module.exports={nativeTransport,nativeTerminalEvidence,expectedNativeRejection};
