import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fixture,producer,read,walk,points,I,R} from './test-fixture.mjs';
import {createWorkerViewLease} from './view-lifetime.mjs';
import {createWorkerBoundary} from './view-boundary.mjs';
import sourceCheck from './source-check.cjs';
import {PROTOCOL,LIMITS} from './protocol.mjs';
import {createGaugeWorkerHtml,workerInjection} from './html.mjs';

test('construction/off is inert; native hello and exact source initialization precede reads',()=>{
 const f=fixture(),p=producer();f.host.attachPipeline(p);assert.equal(f.wire.length,0);
 f.host.setActive(true);f.host.attachPipeline(p);f.host.onLocalFeatures(read(p,0));assert.equal(f.wire.length,0);
 f.worker.ready();assert.equal(f.wire.length,0);f.host.transportAttached();assert.equal(JSON.parse(f.wire[0]).kind,'hello');f.flush();
 assert.equal(f.host.snapshot().queued,0);assert.equal(f.events.at(-1).cameraGauge,null);
});
test('actual isolated runtime consumer executes bootstrap/PnP; full original receipt survives independently',()=>{
 const f=fixture(),p=f.start();walk(f,p);const e=f.events.at(-1),r=JSON.parse(f.responses.at(-1));
 assert.equal(e.kind,'camera-gauge');assert.equal(e.currentSource.readOrdinal,3);assert.equal(r.estimatorSource.readOrdinal,3);
 assert.equal(r.estimatorSource.ownerEpoch,JSON.parse(f.responses.find(v=>JSON.parse(v).kind==='result')).estimatorSource.ownerEpoch);
 assert.deepEqual(r.readHeader.receiptClock,read(p,3).receiptClock);assert.deepEqual(e.currentSource.receiptClock,read(p,3).receiptClock);
 for(const key of ['positionM','physicalFloorId','physicalUp','walkingHeadingRad','captureClock','nativeFrameId','metricScale'])assert.equal(e[key],null);
 assert.equal(e.sourceAuthority,'worker-clone-of-held-parent-scope-not-native-attestation');
 assert.equal('confirmation'in r,false);assert.equal('conditionalPlan'in r,false);
});
test('one in-flight read and bounded FIFO never rebase or skip raw ordinals',()=>{
 const f=fixture(),p=f.start();for(let n=0;n<8;n++)f.host.onLocalFeatures(read(p,n));
 assert.equal(f.host.snapshot().inFlight,'read');assert.equal(f.host.snapshot().queued,7);assert.equal(f.wire.length,1);
 f.flush();const results=f.responses.map(JSON.parse).filter(v=>v.kind==='result');assert.deepEqual(results.map(v=>v.readOrdinal),[0,1,2,3,4,5,6,7]);
});
test('overflow withdraws synchronously instead of silently dropping/rebasing or disposing camera',()=>{
 const f=fixture(),p=f.start();let disposed=0;p.dispose=()=>{disposed++;};
 for(let n=0;n<=LIMITS.queueReads;n++)f.host.onLocalFeatures(read(p,n));
 assert.equal(f.events.at(-1).reason,'worker-queue-overflow');assert.equal(f.host.snapshot().generation,null);assert.equal(f.host.snapshot().queued,0);assert.equal(disposed,0);
});
test('stop/background withdraw before delayed result; replacement ignores only known retired scope',()=>{
 const f=fixture(),p=f.start();f.host.onLocalFeatures(read(p,0));const old=f.wire.shift();
 f.host.setActive(false);assert.equal(f.events.at(-1).cameraGauge,null);assert.equal(f.host.snapshot().generation,null);
 f.host.setActive(true);const next=producer();f.host.attachPipeline(next);f.worker.receive(old);f.flush();
 assert.equal(f.host.snapshot().generation,2);assert.equal(f.host.snapshot().inFlight,null);
 f.host.onLocalFeatures(read(p,1));assert.equal(f.host.snapshot().inFlight,null);
 f.host.onLocalFeatures(read(next,0));f.flush();assert.equal(f.host.snapshot().generation,2);
});
test('an old cleanup cannot close a replacement and final disposal never revives',()=>{
 const f=fixture(),p=f.start();const old=f.host.attachPipeline(p);f.flush();f.host.attachPipeline(producer());f.flush();old();
 assert.equal(f.host.snapshot().generation,3);f.host.dispose();f.host.setActive(true);f.host.attachPipeline(producer());assert.equal(f.host.snapshot().generation,null);
});
test('ack and native-start timeouts are explicit; no current pose survives',()=>{
 for(const ready of [false,true]){const f=fixture(),p=producer();f.host.setActive(true);if(ready)f.worker.ready();f.host.attachPipeline(p);
  const id=[...f.timers.keys()][0];f.fire(id);assert.equal(f.events.at(-1).state,'unavailable');assert.equal(f.events.at(-1).cameraGauge,null);}
});
test('processing lag/backlog cannot authorize a current gauge',()=>{
 const f=fixture(),p=f.start();f.host.onLocalFeatures(read(p,0));f.setClock(1500);f.flush();
 assert.equal(f.events.at(-1).state,'lagging');assert.equal(f.events.at(-1).cameraGauge,null);
});
test('a genuine displayed gauge expires and the next read clears it before processing',()=>{
 const f=fixture(),p=f.start();walk(f,p);assert.ok(f.events.at(-1).cameraGauge);
 const id=[...f.timers.keys()][0];f.fire(id);assert.equal(f.events.at(-1).state,'lagging');assert.equal(f.events.at(-1).cameraGauge,null);
 const g=fixture(),q=g.start();walk(g,q);g.host.onLocalFeatures(read(q,4,points(R,[.3,.04,.03])));
 assert.equal(g.events.at(-1).reason,'worker-current-read-pending');assert.equal(g.events.at(-1).cameraGauge,null);
});
test('wrong source dimensions or ordinal rollback retire before a worker request',()=>{
 for(const patch of [{width:160},{readOrdinal:2},{captureTimestamp:123}]){
  const f=fixture(),p=f.start();f.host.onLocalFeatures({...read(p,0),...patch});assert.equal(f.events.at(-1).reason,'worker-read-invalid');assert.equal(f.host.snapshot().generation,null);
 }
});
test('receipt rollback, getter mutation and unreadable source fail closed',()=>{
 const f=fixture(),p=f.start();f.host.onLocalFeatures(read(p,0));f.flush();const next=read(p,1);next.receiptClock.beforeMs=0;
 f.host.onLocalFeatures(next);assert.equal(f.host.snapshot().generation,null);
 const g=fixture(),q=g.start(),raw=read(q,0);Object.defineProperty(raw,'features',{get(){g.host.setActive(false);return[];}});
 g.host.onLocalFeatures(raw);assert.equal(g.host.snapshot().generation,null);assert.equal(g.events.at(-1).cameraGauge,null);
});
test('malformed/foreign/oversized/unknown response cannot inject a pose or retain authority',()=>{
 for(const value of ['x','x'.repeat(LIMITS.messageChars+1),JSON.stringify({protocol:PROTOCOL,channel:'foreign',kind:'ready'})]){
  const f=fixture(),p=f.start();f.host.onLocalFeatures(read(p,0));f.host.receive(value);assert.equal(f.host.snapshot().generation,null);assert.equal(f.events.at(-1).cameraGauge,null);
 }
 for(const patch of [{generation:2},{generation:999},{generation:'1'},{kind:'injected-pose'}]){
  const f=fixture();f.start();f.host.receive(JSON.stringify({protocol:PROTOCOL,channel:f.host.channel,...patch}));assert.equal(f.host.snapshot().generation,null);
 }
});
test('actual estimator chronology/model/receipt is independently checked beyond callback header echo',()=>{
 for(const mutate of [r=>{r.estimatorSource.readOrdinal=99;},r=>{r.estimatorSource.requestSequence=99;},r=>{r.estimatorSource.modelKey='foreign';},r=>{r.estimatorSource.processingImplementationSha256='f'.repeat(64);},r=>{r.estimatorSource.receipt.afterMs+=1;}]){
  const f=fixture(),p=f.start();f.holdResponses(true);f.host.onLocalFeatures(read(p,0));f.flush();
  const result=JSON.parse(f.responses.at(-1));assert.ok(result.estimatorSource);mutate(result);
  f.host.receive(JSON.stringify(result));assert.equal(f.host.snapshot().generation,null);
 }
});
test('extra fields, fabricated physical scale and inconsistent actual camera transform are refused',()=>{
 for(const mutate of [r=>{r.physicalFloorId='invented';},r=>{r.cameraGauge.scale='metres';},r=>{r.cameraGauge.worldFromCurrentCamera[3]+=2;},r=>{r.cameraGauge.currentFromAnchor.R[0]=-1;}]){
  const f=fixture(),p=f.start();walk(f,p);f.holdResponses(true);f.setClock(600);
  f.host.onLocalFeatures(read(p,4,points(R,[.3,.04,.03])));f.flush();
  const result=JSON.parse(f.responses.at(-1));assert.ok(result.cameraGauge);mutate(result);
  f.host.receive(JSON.stringify(result));assert.equal(f.host.snapshot().generation,null);
 }
});
test('reentrant UI cannot install a replacement before old authority withdrawal completes',()=>{
 let host;const events=[];const f=fixture({onChange:e=>{events.push(e);if(e.cameraGauge)host.attachPipeline(producer());}});host=f.host;const p=f.start();walk(f,p);
 assert.equal(host.snapshot().generation,1);assert.equal(events.at(-1).kind,'camera-gauge');
});
test('UI promise/transport/native failure cannot pause or dispose the recorder producer',async()=>{
 const f=fixture({onChange:()=>Promise.reject(Error('authored'))}),p=producer();f.host.setActive(true);f.worker.ready();f.host.attachPipeline(p);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.host.snapshot().generation,null);
 const g=fixture({send:()=>{throw Error('native absent');}});g.host.setActive(true);g.worker.ready();g.host.attachPipeline(producer());g.host.transportAttached();assert.equal(g.events.at(-1).state,'unavailable');
 const h=fixture();h.start();h.host.workerFailed();assert.equal(h.events.at(-1).reason,'worker-native-host-unavailable');
});
test('worker accepts no caller pose/seed/fix command and ignores retired close without killing new map',()=>{
 const f=fixture(),p=f.start();f.worker.receive(JSON.stringify({protocol:PROTOCOL,channel:f.host.channel,kind:'pose',generation:1,pose:{}}));assert.equal(f.events.at(-1).reason,'worker-context-failed');
 const g=fixture();g.start();g.host.attachPipeline(producer());g.flush();g.worker.receive(JSON.stringify({protocol:PROTOCOL,channel:g.host.channel,kind:'close',generation:1}));assert.equal(g.host.snapshot().generation,2);
});
test('HTML is local/CSP closed; channel cannot escape script; native injection is a JSON string call',()=>{
 const html=createGaugeWorkerHtml('authored</script><script>evil()</script>');assert.equal((html.match(/<script>/g)||[]).length,1);assert.ok(html.includes("connect-src 'none'"));assert.ok(html.includes("default-src 'none'"));
 const code=workerInjection('authored\";evil();');assert.ok(code.endsWith(');true;'));assert.ok(code.includes(JSON.stringify('authored\";evil();')));
});
test('native host is guarded after opt-in and actual main wrapper imports no consumer/legacy solver controller',()=>{
 const native=readFileSync(new URL('./NativeGaugeWorkerView.js',import.meta.url),'utf8'),wrapper=readFileSync(new URL('../NativeCameraGaugePanel.js',import.meta.url),'utf8');
 assert.ok(!native.includes("from 'react-native-webview'"));assert.match(native,/try\{const component=require\('react-native-webview'\)/);assert.match(native,/catch\{bridge.workerFailed\(\)/);
 assert.ok(!wrapper.includes('createLiveGaugeConsumer')&&!wrapper.includes('createCameraGaugeController'));assert.ok(wrapper.includes('createIsolatedGaugeBridge'));
});
test('stale original receipt with recent enqueue cannot publish a genuine newly computed gauge as current',()=>{
 const f=fixture(),p=f.start();walk(f,p);f.setClock(2500);
 f.host.onLocalFeatures(read(p,4,points(R,[.3,.04,.03])));f.flush();
 assert.ok(JSON.parse(f.responses.at(-1)).cameraGauge,'The actual worker did compute independent current-read geometry');
 assert.equal(f.events.at(-1).state,'lagging');assert.equal(f.events.at(-1).cameraGauge,null);
});

test('same-parent receipt age bounds display expiry and future/unknown freshness cannot show a pose',()=>{
 const f=fixture(),p=f.start();walk(f,p);assert.ok(f.events.at(-1).cameraGauge);
 const expires=[...f.timers.values()][0].ms;assert.ok(expires>899&&expires<901);
 assert.equal(f.events.at(-1).freshnessClockRelation,'same-parent-js-performance-receipt-only-not-acquisition');
 assert.ok(f.events.at(-1).sourceReceiptAgeMs>99&&f.events.at(-1).sourceReceiptAgeMs<101);
 f.setClock(0);f.host.onLocalFeatures(read(p,4,points(R,[.3,.04,.03])));f.flush();
 assert.equal(f.events.at(-1).state,'lagging');assert.equal(f.events.at(-1).cameraGauge,null);
});

test('retained native callbacks, ref clearing and old cleanup cannot affect a successor lease',()=>{
 const seen=[],transport={current:null},make=name=>({receive:m=>seen.push(name+':'+m),workerFailed:()=>seen.push(name+':failed'),transportAttached:()=>seen.push(name+':attached'),workerDetached:()=>seen.push(name+':detached')});
 const old=createWorkerViewLease(make('old'),transport,x=>x),next=createWorkerViewLease(make('next'),transport,x=>x);
 next.bindView({injectJavaScript:x=>seen.push('next:sent:'+x)});const currentSend=transport.current;
 old.close();old.onFailure();old.onMessage({nativeEvent:{data:'stale'}});old.bindView(null);
 assert.equal(transport.current,currentSend);transport.current('owned');next.onMessage({nativeEvent:{data:'current'}});
 assert.deepEqual(seen,['next:attached','old:detached','next:sent:owned','next:current']);next.close();assert.equal(transport.current,null);
});
test('local navigation is exact and generated standalone source/complete notices verify before export',()=>{
 const seen=[],lease=createWorkerViewLease({receive(){},workerFailed:()=>seen.push('failed'),workerDetached(){}},{current:null},x=>x);
 assert.equal(lease.allowNavigation({url:'about:blank'}),true);assert.equal(lease.allowNavigation({url:'https://example.invalid'}),false);assert.deepEqual(seen,['failed']);
 assert.match(sourceCheck.checkWorkerSource(),/^[a-f0-9]{64}$/);
});

test('same-document native-effect replay actively re-handshakes on ref attachment without another load-ready event',()=>{
 const transport={current:null},f=fixture({send:message=>transport.current(message)});f.host.setActive(true);
 const view={injectJavaScript:message=>f.wire.push(message)};
 const first=createWorkerViewLease(f.host,transport,x=>x);first.bindView(view);f.worker.ready();f.flush();assert.equal(f.host.snapshot().ready,true);
 first.close();assert.equal(f.host.snapshot().disposed,false);assert.equal(f.host.snapshot().ready,false);
 const next=createWorkerViewLease(f.host,transport,x=>x);next.bindView(view);f.flush();assert.equal(f.host.snapshot().ready,true);
 const p=producer();f.host.attachPipeline(p);f.flush();walk(f,p);assert.equal(f.events.at(-1).kind,'camera-gauge');
 next.close();assert.equal(f.events.at(-1).cameraGauge,null);f.host.dispose();assert.equal(f.host.snapshot().disposed,true);
});
test('SDK57 dependency is exact verified13.16.1 and a55-era13.16.0 substitution is rejected',()=>{
 const require=createRequire(import.meta.url);
 const packagePath=process.env.WALKTHU_GAUGE_WEBVIEW_PATH||path.dirname(require.resolve('react-native-webview/package.json'));
 assert.equal(sourceCheck.checkWorkerDependency(packagePath),'13.16.1');
 const fake=mkdtempSync(path.join(tmpdir(),'walkthu-authored-webview-version-'));
 writeFileSync(path.join(fake,'package.json'),JSON.stringify({name:'react-native-webview',version:'13.16.0'}));
 assert.throws(()=>sourceCheck.checkWorkerDependency(fake),/Exact SDK57/);
});

test('initial availability plus ref hello duplicate acknowledgments are idempotent, foreign hello is not',()=>{
 const f=fixture(),p=f.start();const ack=f.responses.map(JSON.parse).find(r=>r.kind==='ready');
 f.host.receive(JSON.stringify(ack));assert.equal(f.host.snapshot().generation,1);assert.equal(f.host.snapshot().ready,true);
 f.host.receive(JSON.stringify({...ack,helloId:ack.helloId+100}));assert.equal(f.host.snapshot().generation,null);assert.equal(f.host.snapshot().ready,false);
});

test('an actual React render failure is contained within the worker and preserves observation/recorder siblings',async()=>{
 const require=createRequire('/workspace/Walkthu/package.json'),React=require('react'),{createRoot}=require('react-dom/client'),{flushSync}=require('react-dom'),{JSDOM}=require('jsdom');
 const dom=new JSDOM('<div id="root"></div>'),oldWindow=globalThis.window,oldDocument=globalThis.document;
 globalThis.window=dom.window;globalThis.document=dom.window.document;
 const root=createRoot(document.getElementById('root')),Boundary=createWorkerBoundary(React),failures=[];
 const oldError=console.error;console.error=()=>{};
 try{
  function Throws(){throw Error('authored native manager render unavailable');}
  flushSync(()=>root.render(React.createElement('main',null,React.createElement('span',null,'recording'),React.createElement('span',null,'camera observations'),
   React.createElement(Boundary,{onFailure:()=>failures.push('worker-only')},React.createElement(Throws)))));
  assert.equal(document.querySelector('main').textContent,'recordingcamera observations');assert.deepEqual(failures,['worker-only']);
 }finally{flushSync(()=>root.unmount());await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));console.error=oldError;globalThis.window=oldWindow;globalThis.document=oldDocument;dom.window.close();}
});
