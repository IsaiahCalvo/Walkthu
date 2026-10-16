// MIT. Authored three-frame compatibility proof using exact packaged assets, real Chromium/Worker/Basalt.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const HERE=__dirname,sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const {readAssets}=require('./smoke-assets.cjs');
const {createOwner}=require('../public-worker-vio/browser-processes.cjs');
const assert=(v,reason)=>{if(!v)throw Error(reason);};
async function main(){
 const folder=process.argv[2],plan=JSON.parse(fs.readFileSync(path.join(HERE,'smoke-plan.json')));assert(folder?.startsWith('/workspace/scratch/native-worker-vio-external/smoke/'),'supervised-output-only');
 const receipt=path.join(folder,'browser.json');assert(!fs.existsSync(receipt),'fresh-smoke-receipt');
 const result={status:'pending',scope:'authored Chromium-emulated ReactNativeWebView string channel; actual static host+Worker+observed WASM; not Android/WKWebView/physical proof',contention:plan.contention,cases:{nonempty:{status:'not-executed',expectedFrames:2,completedFrames:0,expectedKernelEmissions:2},empty:{status:'not-executed',expectedFrames:1,completedFrames:0,expectedKernelEmissions:0}},expectedFrames:3,publicInput:false,nativeQualifiedPositions:0,externalRequests:0};
 const save=()=>fs.writeFileSync(receipt,JSON.stringify(result,null,2)+'\n');save();let server,browser,context,owner,timer,active=null;const sockets=new Set(),routes=new Map(),requests=[];
 const verify=()=>{const actual=readAssets(plan.assets,plan.manifestSha256);routes.clear();for(const [name,item]of actual)routes.set(name,item);};
 try{
  verify();const {chromium}=require('/workspace/Survey/node_modules/playwright');const {createNativeInputAdapter}=await import('./adapter.mjs'),{createNativeProfile}=await import('./profile.mjs'),fixtures=await import('./fixtures.mjs');
  const configText=routes.get('/config.json').body.toString('utf8');
  server=http.createServer((req,res)=>{const asset=routes.get(req.url);if(req.method!=='GET'||!asset||requests.length>=64){result.unexpectedLocalRequest=true;res.writeHead(400);res.end();return;}requests.push({path:req.url,bytes:asset.body.length,sha256:asset.sha256});res.writeHead(200,{'Content-Type':asset.mime,'Content-Length':String(asset.body.length),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(asset.body);});
  server.on('connection',s=>{if(sockets.size>=8){s.destroy();return;}sockets.add(s);s.once('close',()=>sockets.delete(s));});await new Promise((r,j)=>{server.once('error',j);server.listen(0,'127.0.0.1',r);});const origin='http://127.0.0.1:'+server.address().port;
  for(const name of ['nonempty','empty']){
   active=name;const item=result.cases[name];item.status='started';item.stage='setup';let page=null;const errors=[];owner=createOwner();timer=setInterval(()=>owner.sample(),25);
   try{
    verify();const declaration=fixtures.declaration();declaration.providerPolicy={allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};const profile=createNativeProfile(fixtures.prior(),declaration,configText),adapter=createNativeInputAdapter({profile,deriveProfile:()=>profile});
    // Authored pixels are prepared on Node before the page pulse; this does not erase prior public UI failures.
    const fixtureStarted=performance.now(),texture=new Uint8Array(19200);let seed=7;for(let i=0;i<texture.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;texture[i]=seed>>>24;}
    const shifted=new Uint8Array(texture.length);for(let y=0;y<120;y++)for(let x=1;x<160;x++)shifted[y*160+x]=texture[y*160+x-1];item.fixturePreparationNodeMs=performance.now()-fixtureStarted;
    browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--disk-cache-size=1048576','--media-cache-size=1048576']});owner.sample();context=await browser.newContext();
    await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin){result.externalRequests++;return route.abort();}return route.continue();});
    await context.addInitScript(()=>{
     const RealWorker=window.Worker,live=new Set();window.Worker=class extends RealWorker{constructor(...a){super(...a);live.add(this);}terminate(){live.delete(this);super.terminate();}};
     const started=performance.now();let last=started,phase='setup',pending=null,sequence=0,closed=false;const gaps=[];const timer=setInterval(()=>{const at=performance.now();gaps.push({atMs:at,gapMs:at-last,phase});last=at;if(gaps.length>128)throw Error('heartbeat-cap');},100);
     window.ReactNativeWebView={postMessage(raw){try{const v=JSON.parse(raw);if(!pending||v.context!=='authored-native-smoke'||v.id!==pending.id||performance.now()>=pending.deadline)throw Error('native-smoke-late-or-unmatched-response');if(v.kind==='native-worker-receipt/v1'){if(pending.received)throw Error('duplicate-receipt');pending.received=true;return;}if(v.kind!=='native-worker-result/v1'||!pending.received)throw Error('missing-transport-receipt');const p=pending;pending=null;clearTimeout(p.timer);if(v.error)p.reject(Error(v.error));else p.resolve(v.result);}catch(e){if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(e);}}}};
     window.__nativeVioSmoke={request(action,payload){if(pending||closed)return Promise.reject(Error('smoke-busy-or-closed'));phase=action;return new Promise((resolve,reject)=>{const id=sequence++,allowance=action==='hello'||action==='init'?5000:1000;pending={id,resolve,reject,received:false,deadline:performance.now()+allowance,timer:setTimeout(()=>{if(pending){pending=null;reject(Error('smoke-response-deadline:'+action));}},allowance)};window.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({kind:'native-worker-request/v1',context:'authored-native-smoke',id,action,payload})}));});},retire(){closed=true;phase='retired';window.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({kind:'native-worker-retire/v1',context:'authored-native-smoke'})}));},finish(){clearInterval(timer);const at=performance.now();const tail={atMs:at,gapMs:at-last,phase};return{startedMs:started,endedMs:at,intervalSamples:gaps.length,gaps,tail,maximumGapMs:Math.max(tail.gapMs,...gaps.map(v=>v.gapMs)),liveWorkers:live.size,pending:pending!==null};}};
    });
    page=await context.newPage();page.on('pageerror',e=>errors.push(String(e).slice(0,400)));await page.goto(origin+'/native-worker.html',{waitUntil:'load',timeout:10000});
    const request=(action,payload)=>page.evaluate(({action,payload})=>window.__nativeVioSmoke.request(action,payload),{action,payload});
    item.stage='hello';const hello=await request('hello',{});assert(hello.supported===true&&hello.nativeQualified===false,'real-runtime-capability');
    item.stage='init';const ready=await request('init',{cameraPrior:profile.cameraPrior,declaration:profile.declaration,configText,moduleUrl:origin+'/reactor.wasm',moduleBytes:4657484,moduleSha256:'922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f'});assert(ready.ready===true,'actual-worker-ready');item.frames=[];
    for(let ordinal=0;ordinal<item.expectedFrames;ordinal++){
     if(ordinal===0)adapter.acceptImu(fixtures.initial());else adapter.acceptImu(fixtures.batch([fixtures.sample('gyroscope',17,8),fixtures.sample('accelerometer',20,9),fixtures.sample('gyroscope',22,10),fixtures.sample('accelerometer',25,11)]));
     const frame=fixtures.frame(profile);if(name==='nonempty')frame.pixelsBase64=Buffer.from(ordinal===0?texture:shifted).toString('base64');if(ordinal){frame.sourceClock.value=fixtures.stamp(20);frame.receiptClock.value=fixtures.stamp(21);frame.token+='-2';frame.frameId+='-2';frame.metadataQualification.scope.frameId=frame.frameId;frame.metadataQualification.scope.sourceClock.value=frame.sourceClock.value;}
     item.stage='process:'+ordinal;const reply=await request('process',adapter.prepareFrame(frame));assert(reply.nativeQualified===false&&reply.metricPose===null&&reply.diagnostic?.frontendProcessed===true,'actual-native-process-contract');adapter.complete(reply);item.completedFrames++;
     if(name==='nonempty')assert(typeof reply.backend.actualConsumedNs==='string'&&reply.backend.conditionalCandidate===null,'actual-observed-emission-without-premature-candidate');else assert(reply.diagnostic.observations===0&&reply.backend.resetRequired===true,'actual-empty-source-rejection');
     item.frames.push({ordinal,frontendState:reply.diagnostic.state,frontendCount:reply.diagnostic.observations,kernelEmission:typeof reply.backend.actualConsumedNs==='string',providerState:reply.backend.providerState??null,providerReason:reply.backend.providerReason??null,conditionalCandidatePresent:reply.backend.conditionalCandidate!=null,sourceResetRequired:reply.backend.resetRequired??false});
    }
    item.stage='dispose';const disposed=await request('dispose',{});assert(disposed.disposed===true&&disposed.hostRetirement?.workerTerminationRequired===true&&disposed.hostRetirement?.poisonedAbiReentry===false,'actual-retirement-witness');item.retirement=disposed.hostRetirement;
    await page.evaluate(()=>window.__nativeVioSmoke.retire());await page.waitForTimeout(250);item.heartbeat=await page.evaluate(()=>window.__nativeVioSmoke.finish());assert(item.heartbeat.liveWorkers===0&&!item.heartbeat.pending,'owned-worker-retired');assert(item.heartbeat.intervalSamples>=2&&item.heartbeat.maximumGapMs<=250,'unchanged-250ms-UI-gate');assert(errors.length===0,'page-errors');item.status='passed';
   }catch(e){item.status='failed';item.reason=String(e.message||e).slice(0,400);if(page)try{item.failureHeartbeat=await page.evaluate(()=>{window.__nativeVioSmoke.retire();return window.__nativeVioSmoke.finish();});}catch{item.failureHeartbeat='unavailable';}}
   finally{
    try{if(context){await context.close();context=null;}if(browser){await browser.close();browser=null;}clearInterval(timer);item.processCleanup=await owner.close();owner=null;assert(item.processCleanup.liveAbsent,'case-live-process-cleanup');verify();item.finalAssetGuards='passed';}
    catch(e){item.status='failed';item.cleanupError=String(e.message||e).slice(0,400);save();throw e;}
    item.pageErrors=errors;save();
   }
  }
  result.status=Object.values(result.cases).every(c=>c.status==='passed')&&!result.externalRequests&&!result.unexpectedLocalRequest?'passed':'failed';
 }catch(e){result.status='failed';result.reason=String(e.message||e).slice(0,400);if(active&&result.cases[active].status==='started')result.cases[active].status='failed';}
 finally{
  clearInterval(timer);try{if(context)await context.close();if(browser)await browser.close();if(owner)result.terminalProcessCleanup=await owner.close();for(const s of sockets)s.destroy();if(server)await new Promise(r=>server.close(r));verify();result.finalAssetGuards='passed';}catch(e){result.status='failed';result.finalizationError=String(e.message||e).slice(0,400);}result.requests=requests;save();
 }
 console.log(JSON.stringify({status:result.status,cases:Object.fromEntries(Object.entries(result.cases).map(([k,v])=>[k,{status:v.status,expectedFrames:v.expectedFrames,completedFrames:v.completedFrames,reason:v.reason??null}]))}));return result.status==='passed'?0:1;
}
main().then(code=>process.exitCode=code).catch(e=>{console.error(String(e));process.exitCode=1;});
