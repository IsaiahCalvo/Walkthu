// MIT. Actual page driver under authored fake endpoints/clocks only; no WASM.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 let now=0,serial=0,worker;const timers=new Map(),intervals=new Map();
 const context={window:{},performance:{now:()=>now},Uint8Array,ArrayBuffer,atob:v=>Buffer.from(v,'base64').toString('binary'),setTimeout:(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),setInterval:(fn,ms)=>{const id=++serial;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id)};
 context.Worker=class{
  constructor(){assert.equal(intervals.size,1,'pulse armed before Worker/setup awaits');worker=this;this.terminated=false;this.defer=false;}
  postMessage(packet){this.packet=packet;if(!this.defer)queueMicrotask(()=>this.reply());}
  reply(){this.onmessage?.({data:{id:this.packet.id,status:'ok',result:{disposed:this.packet.action==='dispose'},trace:[]}});}
  terminate(){this.terminated=true;}
 };
 vm.runInNewContext(fs.readFileSync(__dirname+'/page.js','utf8'),context);
 return{page:context.window,timers,intervals,get worker(){return worker;},set now(v){now=v;},pulse(){for(const{fn}of intervals.values())fn();}};
}
const packet=()=>Buffer.alloc(76800).toString('base64');
test('page has pulse from setup and observed final gap remains gated',async()=>{const x=fixture();await x.page.startFlow();x.now=20;x.pulse();x.now=40;x.pulse();x.now=341;const result=await x.page.stopFlow();assert.equal(result.uiGatePassed,false);assert.equal(result.heartbeat.maximumGapMs,301);assert.equal(result.workerTerminated,true);assert.equal(result.pending,false);assert.equal(x.intervals.size,0);});
test('late900ms reply rejects even before timer callback',async()=>{const x=fixture();await x.page.startFlow();x.worker.defer=true;const work=x.page.processFlow({},packet());x.now=900;x.worker.reply();await assert.rejects(work,/late-or-clock-rollback/);assert.equal(x.worker.terminated,true);assert.equal(x.timers.size,0);});
test('actual frame1001 watchdog owns termination and pending rejection',async()=>{const x=fixture();await x.page.startFlow();x.worker.defer=true;const work=x.page.processFlow({},packet());const watchdog=[...x.timers.values()].find(v=>v.ms===1001);assert.ok(watchdog);x.now=1001;watchdog.fn();await assert.rejects(work,/watchdog-1001/);assert.equal(x.worker.terminated,true);});
test('successful frame carries real same-realm clock elapsed then disposal',async()=>{const x=fixture();await x.page.startFlow();x.now=20;x.pulse();const result=await x.page.processFlow({},packet());assert.equal(result.pageFrameWallMs,0);assert.equal(result.rpcWallMs,0);x.now=40;x.pulse();const stop=await x.page.stopFlow();assert.equal(stop.uiGatePassed,true);assert.equal(stop.workerTerminated,true);});
