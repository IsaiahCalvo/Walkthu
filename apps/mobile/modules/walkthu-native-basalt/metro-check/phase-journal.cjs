// SPDX-License-Identifier: MIT
// Research host-clock observations only. No module paths, event messages or sensor clocks.
const fs=require('node:fs'),path=require('node:path');
function createPhaseJournal(output,options={}){
 const now=options.now??(()=>Number(process.hrtime.bigint())/1e6);
 const save=options.save??(value=>fs.writeFileSync(path.join(output,'metro-phases.json'),JSON.stringify(value,null,2)+'\n'));
 const started=now(),events=Object.create(null),marks=[];
 let previous=started,lastSaved=started,overflow=0,done=0,total=0,nextProgress=0;
 function time(){const current=now();if(!Number.isFinite(current)||current<previous)throw Error('host-monotonic-clock');previous=current;return current-started;}
 function publish(){const elapsedMs=time();lastSaved=previous;save({schema:'native-basalt-metro-host-phases/v1',clock:'node-process-hrtime-monotonic',elapsedMs,marks:[...marks],reporterEventCounts:{...events},progress:{done,total},omittedMarks:overflow,sourceOrCaptureClock:false,causeInferred:false});}
 function mark(phase){if(typeof phase!=='string'||!/^[a-z0-9-]{1,64}$/.test(phase))throw Error('bounded-phase-name');const entry={phase,elapsedMs:time()};if(marks.length<128)marks.push(entry);else overflow=Math.min(Number.MAX_SAFE_INTEGER,overflow+1);publish();}
 function progress(nextDone,nextTotal){if(!Number.isSafeInteger(nextDone)||!Number.isSafeInteger(nextTotal)||nextDone<0||nextTotal<nextDone)throw Error('metro-progress-invalid');done=nextDone;total=nextTotal;if(done>=nextProgress||done===total){nextProgress=done+128;mark('graph-progress');}}
 function reporter(delegate){return{update(event){const type=event?.type;if(typeof type!=='string'||!/^[a-zA-Z0-9_.:-]{1,64}$/.test(type))throw Error('bounded-reporter-event-type');if(!Object.hasOwn(events,type)&&Object.keys(events).length>=64)throw Error('reporter-event-type-cap');const first=!Object.hasOwn(events,type);events[type]=Math.min(Number.MAX_SAFE_INTEGER,(events[type]??0)+1);time();if(first||previous-lastSaved>=500)publish();return delegate.update.call(delegate,event);}};}
 return Object.freeze({mark,progress,reporter});
}
module.exports={createPhaseJournal};
