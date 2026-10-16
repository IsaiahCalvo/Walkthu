// MIT. Proposed Node infrastructure/transaction metadata only, no pixels/IMU vectors/pose/raw source rows.
const fs=require('node:fs');
const ALLOWED=new Set(['case','frameOrdinal','expectedFrames','dispatchedFrames','completedFrames','pid','elapsedMs','deadlineMs','stageBudgetMs','status','reason','activeOwned','guardedBytes','guardedFiles']);
function createJournal(file,now=()=>performance.now()){
 const fd=fs.openSync(file,'wx');let closed=false,count=0,last=null,total=0;
 return Object.freeze({record(stage,fields={}){
  if(closed||typeof stage!=='string'||!stage.length||stage.length>96||count>=8192)throw Error('phase-journal-stage-cap');
  const at=now();if(!Number.isFinite(at)||at<0||last!==null&&at<last)throw Error('phase-journal-clock-reset');last=at;
  for(const[k,v]of Object.entries(fields)){if(!ALLOWED.has(k)||v!==null&&!['string','number','boolean'].includes(typeof v)||typeof v==='string'&&v.length>256||typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER))throw Error('phase-journal-metadata-only');}
  const line=JSON.stringify({ordinal:count,stage,realm:'node',nowMs:at,timeOriginMs:performance.timeOrigin,observedWallUtc:new Date().toISOString(),...fields})+'\n';const bytes=Buffer.byteLength(line);if(bytes>2048||total+bytes>8388608)throw Error('phase-journal-byte-cap');fs.writeSync(fd,line);count++;total+=bytes;return count;
 },close(){if(closed)return;closed=true;fs.closeSync(fd);},snapshot:()=>({events:count,bytes:total,closed})});
}
module.exports={createJournal};
