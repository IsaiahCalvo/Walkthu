// MIT. Dedicated loopback public-data research receiver; never serves native/customer input.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function createDurableInbox(folder){
 const raw=fs.openSync(path.join(folder,'raw.jsonl'),'wx'),trace=fs.openSync(path.join(folder,'trace.jsonl'),'wx');const sizes=new Map([[raw,0],[trace,0]]);let expected=null,receiving=false,closed=false,accepted=0,finished=0,partialBodies=0,rawRowsWritten=0,traceRecordsWritten=0;
 function line(fd,value){const text=JSON.stringify(value)+'\n',bytes=Buffer.byteLength(text);if(bytes>1048576||sizes.get(fd)+bytes>128*1024**2)throw Error('bounded-durable-file');fs.writeSync(fd,text);sizes.set(fd,sizes.get(fd)+bytes);fs.fsyncSync(fd);}
 return{
  expect(value){if(closed||receiving||expected&&!expected.finished)throw Error('prior-durable-footer-required');if(!Number.isSafeInteger(value.id)||value.id<1||!['init','frame','dispose'].includes(value.action))throw Error('fixed-inbox-record');expected={...value,accepted:null,finished:false};},
  receive(req,res){
   if(closed||receiving||!expected||expected.accepted||req.method!=='POST'||req.headers['content-type']!=='application/json'||!Number.isSafeInteger(Number(req.headers['content-length']))||Number(req.headers['content-length'])<1||Number(req.headers['content-length'])>1048576){res.writeHead(400);res.end();return;}
   receiving=true;let bytes=0,chunks=[],terminal=false;const fail=()=>{if(terminal)return;terminal=true;receiving=false;partialBodies++;res.writeHead(400);res.end();};
   req.setTimeout(5000,()=>{fail();req.destroy();});req.on('aborted',fail);req.on('error',fail);req.on('data',chunk=>{bytes+=chunk.length;if(bytes>1048576){fail();req.destroy();return;}chunks.push(chunk);});
   req.on('end',()=>{
    if(terminal)return;
    try{
     const body=Buffer.concat(chunks),sha256=hash(body),record=JSON.parse(body.toString('utf8'));
     if(bytes!==Number(req.headers['content-length'])||sha256!==req.headers['x-walkthu-body-sha256']||record.transportVersion!=='public-research-loopback-inbox-v2'||record.id!==expected.id||record.action!==expected.action||record.authority!=='provided-TUMVI-room1-calibration-no-phone-authority/high-detail-v1'||!Array.isArray(record.trace)||record.trace.length>256||record.traceDropped!==0||'pixels'in record)throw Error('actual-bounded-public-record');
     if(expected.action==='frame'){
      if(!record.row||Object.keys(record.row).sort().join()!=='affines,features,input,output,provider'||record.index!==expected.index||JSON.stringify(record.row?.input)!==JSON.stringify(expected.header))throw Error('exact-expected-current-source-input');line(raw,record.row);rawRowsWritten++;
     }else if(record.row!==null||record.index!==null)throw Error('nonframe-journal-shape');
     line(trace,{id:record.id,action:record.action,index:record.index,trace:record.trace,workerCompletedMs:record.workerCompletedMs,workerTimeOrigin:record.workerTimeOrigin});traceRecordsWritten++;
     expected.accepted={record,sha256,bodyBytes:bytes};accepted++;terminal=true;receiving=false;
     const text=JSON.stringify({stored:true,transportVersion:'public-research-loopback-inbox-v2',id:record.id,sha256});res.writeHead(200,{'content-type':'application/json','content-length':Buffer.byteLength(text),'cache-control':'no-store'});res.end(text);
    }catch{fail();}
   });
  },
  finish(footer){if(!expected?.accepted||expected.finished||footer.id!==expected.id||footer.sha256!==expected.accepted.sha256||footer.bodyBytes!==expected.accepted.bodyBytes||!Number.isFinite(footer.journalWallMs)||footer.journalWallMs<0||footer.journalWallMs>=5000)throw Error('hashed-durable-footer');line(trace,{id:footer.id,index:expected.index,kind:'durable-footer',...footer});expected.finished=true;finished++;return expected.accepted.record;},
  snapshot(){return{closed,receiving,accepted,finished,rawRowsWritten,traceRecordsWritten,failedOrAbortedBodies:partialBodies,currentId:expected?.id??null,currentAccepted:!!expected?.accepted,currentFinished:!!expected?.finished};},
  close(){if(receiving)throw Error('inbox-body-cleanup-unproven');if(!closed){fs.closeSync(raw);fs.closeSync(trace);closed=true;}return{...this.snapshot(),unknownUnfinishedTails:accepted-finished};}
 };
}
module.exports={createDurableInbox};
