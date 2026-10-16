// MIT. Linux case-owned descendants only; PID starttime prevents stale PID signalling.
const fs=require('node:fs');
function stat(text){const p=text.lastIndexOf(')');if(p<1)throw Error('proc-stat');const a=text.slice(p+2).trim().split(/\s+/);return{state:a[0],ppid:Number(a[1]),start:a[19]}}
function all(){const rows=new Map();for(const name of fs.readdirSync('/proc'))if(/^\d+$/.test(name)){try{rows.set(Number(name),{pid:Number(name),...stat(fs.readFileSync('/proc/'+name+'/stat','utf8'))})}catch{}}return rows}
function descendants(rows,parent){const ids=new Set();let progress=true;while(progress){progress=false;for(const r of rows.values())if(!ids.has(r.pid)&&(r.ppid===parent||ids.has(r.ppid))){ids.add(r.pid);progress=true}}return [...ids].map(id=>rows.get(id))}
function identity(r){return r.pid+':'+r.start}
function createOwner(){
 const baseline=new Set(descendants(all(),process.pid).map(identity)),owned=new Map();
 function sample(){for(const r of descendants(all(),process.pid))if(!baseline.has(identity(r))){if(owned.size>=128&&!owned.has(identity(r)))throw Error('case-owned-process-cap');owned.set(identity(r),r)}return owned.size}
 sample();let closed=false;
 const current=()=>{const rows=all();return[...owned.values()].map(r=>rows.get(r.pid)).filter(r=>r&&owned.has(identity(r))&&r.state!=='Z')};
 const signal=(rows,sig)=>{for(const r of rows){let now;try{now={pid:r.pid,...stat(fs.readFileSync('/proc/'+r.pid+'/stat','utf8'))}}catch{continue}if(now&&identity(now)===identity(r)&&now.state!=='Z')try{process.kill(r.pid,sig)}catch(e){if(e.code!=='ESRCH')throw e}}};
 const wait=async ms=>{const end=performance.now()+ms;while(current().length&&performance.now()<end)await new Promise(r=>setTimeout(r,25))};
 return{sample,
  async close(){if(closed)throw Error('case-owner-already-closed');closed=true;sample();let live=current();if(live.length){signal(live,'SIGTERM');await wait(500)}live=current();if(live.length){signal(live,'SIGKILL');await wait(500)}live=current();return{observed:owned.size,remainingLive:live.map(r=>({pid:r.pid,start:r.start,state:r.state})),scope:'only descendants observed after this case baseline, matched starttime; dead/zombie adoptees reaped by outer subreaper at whole-stage exit',liveAbsent:live.length===0}}
 };
}
module.exports={stat,descendants,identity,createOwner};
