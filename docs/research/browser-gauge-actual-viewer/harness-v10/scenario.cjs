/* Real viewer, real emitted Worker and authored canvas camera. No numerical
 * runtime imports, pose/feature injection or mock Worker in this driver. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {chromium}=require(process.env.WALKTHU_PLAYWRIGHT_MODULE);
const {aggregate}=require('./safe-aggregate.cjs');
const {exportInputLedger}=require('./ledger-export.cjs');
const {assertOwnedDataGraph,routeOwnProtocol,encodeMessage,createInputLedger,forwardWithLedger}=require('./input-ledger.cjs');
const {classifyPointVisibility,inspectPoint,runIndependentCases}=require('./point-readiness.cjs');
const {attemptConfirmation,classifyStageWindow,classifyRegistration,mapIdentity,sameNumericalMap,qualifiedMapReply}=require('./classification.cjs');
const output=path.resolve(process.argv[2]),origin='http://127.0.0.1:3067';
assert(!fs.existsSync(output));fs.mkdirSync(output);
const cases=[],cleanupErrors=[];let nativeWorkers=[];
const gaugeSource=path.resolve('apps/web/src/components/viewer/indoor-tracking/browser-gauge');
let expectedNoticeInventory,expectedNotices;
async function prepareNotices(){
 // Legal metadata only: no numerical/runtime/geometry module is imported here.
 const mod=await import(require('node:url').pathToFileURL(path.join(gaugeSource,'license-notices.mjs')).href);
 expectedNoticeInventory=mod.BROWSER_GAUGE_LICENSE_NOTICES;
 assert.equal(expectedNoticeInventory.length,9,'all nine retained unique distribution notices');
 for(const notice of expectedNoticeInventory){
  assert.equal(crypto.createHash('sha256').update(notice.text).digest('hex'),notice.sha256);
  for(const source of notice.sources)assert.equal(fs.readFileSync(path.join(gaugeSource,source),'utf8'),notice.text,'notice equals full retained source bytes');
 }
 expectedNotices=Object.fromEntries(expectedNoticeInventory.map(x=>[x.sha256,x.text]));
}
async function realWorkerNotices(page,first){
 const worker=page.workers().find(w=>w.url()===first.worker.url);assert(worker,'actual current gauge Worker URL corresponds to native Playwright Worker');
 const proof=await worker.evaluate(()=>{const key='walkthuBrowserGaugeLicenseNotices',d=Object.getOwnPropertyDescriptor(globalThis,key),v=globalThis[key];return{
  documentType:typeof document,workerGlobalScope:typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope,
  descriptor:d?{enumerable:d.enumerable,writable:d.writable,configurable:d.configurable}:null,
  frozen:Array.isArray(v)&&Object.isFrozen(v)&&v.every(x=>Object.isFrozen(x)&&Object.isFrozen(x.sources)),notices:v};});
 assert.equal(proof.documentType,'undefined');assert.equal(proof.workerGlobalScope,true);
 assert.deepEqual(proof.descriptor,{enumerable:false,writable:false,configurable:false});assert.equal(proof.frozen,true);
 assert.deepEqual(proof.notices,expectedNoticeInventory,'real emitted Worker retains complete exact distribution notices');
 return{url:worker.url(),documentType:proof.documentType,workerGlobalScope:true,descriptor:proof.descriptor,frozen:true,
  notices:proof.notices.map(x=>({sha256:x.sha256,sources:x.sources,bytes:Buffer.byteLength(x.text)}))};
}
function emittedNotices(bytes){
 // Compilation may quote license text; normalize only JS string escapes, never
 // replace application assets or infer a notice from its filename/hash alone.
 let text=bytes.toString('utf8');for(let i=0;i<3;i++)text=text.replace(/\\r/g,'\r').replace(/\\n/g,'\n').replace(/\\"/g,'"').replace(/\\'/g,"'").replace(/\\\\/g,'\\');
 return Object.fromEntries(Object.entries(expectedNotices).map(([name,notice])=>[name,text.includes(notice)]));
}

const publish=(n,v)=>fs.writeFileSync(path.join(output,n),JSON.stringify(v,null,2)+'\n');
async function preserveInputLedger(page,spec,result){
 if(result.inputLedgerFile||result.inputLedgerExportAttempted)return;
 result.inputLedgerExportAttempted=true;
 const started=performance.now(),filename=spec.name+'-actual-worker-inputs.json';
 try{
  const exported=await exportInputLedger(page,path.join(output,filename));result.inputLedgerFile=filename;
  result.inputLedger={...exported.summary,actualArtifactBytes:exported.bytes,sha256:exported.sha256,exportChunks:exported.chunks,authority:'exact authored pre-post argument graph and post outcomes; no Worker receipt/acquisition/physical device claim'};
 }catch(error){result.inputLedgerCaptureFailure=String(error?.name??'UNKNOWN');if(error.ledgerPartialPath){result.inputLedgerPartialFile=path.basename(error.ledgerPartialPath);result.inputLedgerPartialBytes=error.ledgerExportBytes;}throw error;}
 finally{result.inputLedgerExtractionWallMs=performance.now()-started;}
}

async function trace(page){return page.evaluate(()=>({rows:window.__browserGaugeQA.rows,workers:window.__browserGaugeQA.workers,frames:window.__browserGaugeQA.frames,
  motionFrames:window.__browserGaugeQA.motionFrames,ticks:window.__browserGaugeQA.ticks,drawMs:window.__browserGaugeQA.drawMs,violations:window.__browserGaugeQA.violations,overflow:window.__browserGaugeQA.overflow,inputLedger:window.__browserGaugeQA.inputLedger.summary()}));}
async function last(page){return page.evaluate(()=>{const q=window.__browserGaugeQA,w=q.workers.filter(x=>x.gauge&&!x.terminated).at(-1);return w?{worker:w,request:q.rows.filter(x=>x.worker===w.index&&x.direction==='request').at(-1),response:q.rows.filter(x=>x.worker===w.index&&x.direction==='response').at(-1)}:null;});}
async function current(page){await page.waitForFunction(()=>{const q=window.__browserGaugeQA,w=q.workers.filter(x=>x.gauge&&!x.terminated).at(-1);return w&&q.rows.some(x=>x.worker===w.index&&x.direction==='response'&&x.currentSource);},{},{timeout:12000});return last(page);}
async function expand(page){const b=page.getByRole('button',{name:/^Location(?:\s|$)/});await b.waitFor();if(await b.getAttribute('aria-expanded')!=='true')await b.click();}
async function targetReady(page,{pageKey='fixture-pdf:0',expectedSheet=1,t=null,requirePicker=false,stableMs=120,stage='point'}={}){
 const deadline=performance.now()+12000;let since=null,last=null,first=null;
 while(performance.now()<deadline){const snapshot=await page.evaluate(inspectPoint,{pageKey,expectedSheet,t});const status=classifyPointVisibility(snapshot,requirePicker);last={snapshot,status};
  if(status.ready){since??=performance.now();first??=last;if(performance.now()-since>=stableMs){await page.evaluate(row=>window.__browserGaugeQA.recordHarness(row),{direction:'authored-pointer-readiness',stage,first,last,stableMs});return snapshot;}}
  else since=null;await page.waitForTimeout(50);
 }
 await page.evaluate(row=>window.__browserGaugeQA.recordHarness(row),{direction:'authored-pointer-readiness-failed',stage,first,last,stableMs});throw Error('actual target/pointer readiness failed: '+stage+' '+last?.status.reason);
}
async function point(page,t=null){const snapshot=await targetReady(page,{t,requirePicker:true,stage:'physical-pointer'});return{x:snapshot.point.x,y:snapshot.point.y,pageWidth:snapshot.sourceWidth,pageHeight:snapshot.sourceHeight};}
async function initialFix(page){await expand(page);await page.getByRole('button',{name:'I am here',exact:true}).click();await page.getByTestId('physical-location-picker').waitFor();const p=await point(page);await page.mouse.click(p.x,p.y);await page.getByTestId('physical-location-picker').waitFor({state:'detached'});return p;}
async function start(page){await expand(page);const check=page.getByRole('button',{name:'Check camera + motion',exact:true});if(!await check.isVisible()){await page.getByRole('button',{name:'Camera motion',exact:true}).click();await page.getByText('Camera motion is unavailable on this browser.',{exact:true}).waitFor();await check.waitFor();}await check.click();return current(page);}
async function move(page,t,phase,duration=1500){await page.evaluate(({t,phase,duration})=>window.__browserGaugeQA.move(t,.035,duration,phase),{t,phase,duration});}
async function realFix(page,t,index,moving=false){const rowStart=await page.evaluate(()=>window.__browserGaugeQA.rows.length);await page.getByRole('button',{name:'I am here',exact:true}).click();await page.getByTestId('physical-location-picker').waitFor();const p=moving?null:await point(page,t);
 const result=moving?await page.evaluate(()=>window.__browserGaugeQA.armMovingFix()):await page.evaluate(({x,y})=>window.__browserGaugeQA.armFix(x,y),p);
 if(!result.dispatched&&result.reason!=='no-genuine-current-worker-pose-within3s')throw Error('authored fixture/control failure: '+result.reason);
 if(result.dispatched)await page.getByTestId('physical-location-picker').waitFor({state:'detached'});
 else await page.getByRole('button',{name:'Cancel selection',exact:true}).click();
 await page.waitForTimeout(250);
 const q=await trace(page),confirmation=attemptConfirmation(q.rows,rowStart);
 return{index,dispatch:result,actualRequest:confirmation.request,actualReply:confirmation.reply};
}
async function stop(page){await expand(page);const state=await last(page);await page.getByRole('button',{name:'Pause',exact:true}).click();if(state)await page.waitForFunction(i=>window.__browserGaugeQA.workers[i].terminated,state.worker.index);await page.getByRole('button',{name:'Resume',exact:true}).waitFor();return state?.worker.index??null;}
async function resumeStart(page){await page.getByRole('button',{name:'Resume',exact:true}).click();return start(page);}
async function inspectHealth(page){return{overlayCount:await page.locator('nextjs-portal [data-nextjs-dialog]').count(),viewerCount:await page.getByTestId('walkthrough-viewer').count()};}
function assertHealth(health){assert.equal(health.overlayCount,0,'no framework overlay');assert.equal(health.viewerCount,1,'actual viewer');}
async function assertHealthy(page){assertHealth(await inspectHealth(page));}
async function browseAndLink(page){
 const before=await trace(page),worker=before.workers.filter(x=>x.gauge&&!x.terminated).at(-1);assert(worker,'real current Worker before browsing');
 const resetBefore=before.rows.filter(x=>x.direction==='request'&&x.op==='reset-registration').length,levelBefore=before.rows.filter(x=>x.direction==='request'&&x.op==='level').length;
 const rail=page.getByTestId('floor-rail');if(await rail.getAttribute('data-open')!=='true')await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();
 await page.getByRole('button',{name:'Sheets',exact:true}).click();await rail.getByRole('button',{name:/\bSheet 2\b/}).click();await targetReady(page,{pageKey:'fixture-pdf:1',expectedSheet:2,stage:'rail-to-sheet2'});
 await page.getByRole('button',{name:'Link pages',exact:true}).click();await page.getByTestId('viewer-page-link-overlay').waitFor();
 await page.waitForTimeout(700);await page.screenshot({path:path.join(output,'real-viewer-link-focus.png')});
 await page.getByRole('button',{name:'Done',exact:true}).click();await page.getByTestId('viewer-page-link-overlay').waitFor({state:'detached'});
 await rail.getByRole('button',{name:/\bSheet 1\b/}).click();
 // Detect the historical800ms stale live-sync overwrite; do not wait it away
 // before requesting the newer page, and do not retry the navigation click.
 await targetReady(page,{stableMs:1100,stage:'Done-immediate-Sheet1-stays-current'});
 const after=await trace(page),same=after.workers[worker.index];assert(!same.terminated,'browsing/link focus preserves physical source');
 assert.equal(after.rows.filter(x=>x.direction==='request'&&x.op==='reset-registration').length,resetBefore,'page browsing/focus is not calibration reset');
 assert.equal(after.rows.filter(x=>x.direction==='request'&&x.op==='level').length,levelBefore,'page browsing is not physical level change');
 const framesBefore=before.rows.filter(x=>x.worker===worker.index&&x.direction==='response'&&x.currentSource).length,framesAfter=after.rows.filter(x=>x.worker===worker.index&&x.direction==='response'&&x.currentSource).length;
 assert(framesAfter>framesBefore,'real Worker continues processing while browsing/link focus');
 return{worker:worker.index,framesBefore,framesAfter,resetBefore,levelBefore,sourcePreserved:true};
}
async function one(browser,spec){
 const context=await browser.newContext({viewport:{width:1100,height:900},reducedMotion:'no-preference',serviceWorkers:'block'});
 await context.addInitScript({content:'window.__h10ClassifyPoint = '+classifyPointVisibility.toString()+';window.__h10Map = (()=>{'+mapIdentity.toString()+';'+sameNumericalMap.toString()+';'+qualifiedMapReply.toString()+';return {sameNumericalMap,qualifiedMapReply};})();'});
 await context.addInitScript({content:'window.__h10InputLedger = (()=>{'+assertOwnedDataGraph.toString()+';'+routeOwnProtocol.toString()+';'+encodeMessage.toString()+';'+createInputLedger.toString()+';'+forwardWithLedger.toString()+';return {routeOwnProtocol,createInputLedger,forwardWithLedger};})();'});
 await context.addInitScript({path:path.join(__dirname,'camera-input.cjs')});
 const page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(60000);
 const errors=[],consoleErrors=[],platformDiagnostics=[],warnings=[],blocked=[],requests=[],assets=[],assetTasks=[],assetFailures=[];let assetBytes=0;nativeWorkers=[];
 page.on('pageerror',e=>{if(errors.length<16)errors.push(String(e.message).slice(0,1000));});
 page.on('console',m=>{if(m.type()==='error'){const text=m.text();if(text==='Could not create a session because: No runtimes supported the requested configuration'){if(platformDiagnostics.length<16)platformDiagnostics.push({text,classification:'expected-headless-native-WebXR-unsupported; real unavailable UI separately asserted'});}else if(consoleErrors.length<16)consoleErrors.push(text.slice(0,1500));}if(m.type()==='warning'&&warnings.length<16)warnings.push(m.text().slice(0,1500));});
 page.on('worker',w=>{const row={url:w.url(),genuinePlaywrightWorkerEvent:true,closed:false};nativeWorkers.push(row);w.on('close',()=>row.closed=true);assetTasks.push(w.evaluate(()=>({href:self.location.href,documentType:typeof document,workerGlobalScope:typeof WorkerGlobalScope!=='undefined'&&self instanceof WorkerGlobalScope,timeOrigin:performance.timeOrigin})).then(v=>row.realm=v,e=>row.realmFailure=String(e).slice(0,500)));});
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(!['http:','https:'].includes(u.protocol))return route.continue();
  if(u.origin!==origin||!['GET','HEAD'].includes(req.method())){if(blocked.length<32)blocked.push({method:req.method(),origin:u.origin,path:u.pathname});return route.abort('blockedbyclient');}
  if(requests.length>=512)throw Error('request telemetry cap');requests.push({method:req.method(),path:u.pathname,resourceType:req.resourceType()});
  if(/^\/api\/walkthroughs\/(synthetic-page-link-host|synthetic-browser-gauge)\/annotations$/.test(u.pathname))return route.fulfill({json:{annotations:[]}});return route.continue();});
 page.on('response',response=>{const u=new URL(response.url());if(u.origin===origin&&u.pathname.endsWith('.js')&&assets.length<64)assetTasks.push(response.body().then(b=>{if(b.length>8*1024**2||assetBytes+b.length>32*1024**2)throw Error('script asset telemetry8MiB-file/32MiB-total cap');assetBytes+=b.length;assets.push({path:u.pathname,status:response.status(),bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex'),containsGaugeProtocol:b.includes(Buffer.from('walkthu-browser-camera-gauge-worker/v1')),containsFullNotices:emittedNotices(b)});}));});
 const result={name:spec.name,state:'running',route:spec.route,motionProtocol:spec.motion,authoredCamera:'real CanvasCaptureMediaStreamTrack, not hardware',noInjectedFeaturesOrPoses:true};cases.push(result);publish('progress.json',cases);let failure;
 try{
  await page.goto(origin+spec.route,{waitUntil:'domcontentloaded'});await page.getByTestId('walkthrough-viewer').waitFor();await page.locator('[data-page-key="fixture-pdf:0"] canvas').first().waitFor({timeout:60000});await assertHealthy(page);
  result.pageIdentity={url:page.url(),title:await page.title()};assert.equal(result.pageIdentity.title,'Walkthrough');
  result.initialManualFix=await initialFix(page);const first=await start(page);assert.equal(first.response.planState.anchorCount,0,'pre-camera manual fix cannot attach future pose');
  result.firstRealWorker=first;result.distributedWorkerNotices=await realWorkerNotices(page,first);result.mainStart=await page.evaluate(()=>performance.now());
  const fixes=[];
  if(spec.motion==='continuous'){
   await page.evaluate(()=>window.__browserGaugeQA.beginContinuousPath());
   for(const[index,stage]of[[1,'fix-A'],[2,'fix-B'],[3,'fix-C']]){
    const observedWindow=await page.evaluate(stage=>window.__browserGaugeQA.waitForStage(stage,1500),stage);
    const fix=await realFix(page,null,index,true);fix.requestedStage=stage;fix.observedWindow=observedWindow;
    Object.assign(fix,classifyStageWindow(stage,fix.dispatch));
    fixes.push(fix);
   }
  }else{
   // Preserved V6 endpoint-held control, including its genuine negative window.
   await move(page,[.7,.04,.03],'baseline',2000);
   for(const[index,t]of[[1,[.4,.04,.03]],[2,[.6,.04,.03]],[3,[.4,.24,.03]]]){
    await move(page,t,'fix-'+index,1000);fixes.push(await realFix(page,t,index));if(!fixes.at(-1).dispatch.dispatched)break;
   }
  }
  result.actualFixes=fixes;
  const registration=classifyRegistration(fixes);Object.assign(result,registration);
  const {threeFixesCaptured,registrationAccepted}=registration;
  result.requestedStageWindowsHonored=spec.motion==='continuous'?fixes.length===3&&fixes.every(x=>x.dispatchStageMatchesRequest===true):null;
  result.crossedStageWindowCount=spec.motion==='continuous'?fixes.filter(x=>x.stageWindowOutcome==='crossed-stage').length:null;
  if(registrationAccepted){
   const lastConfirmedOrdinal=fixes.at(-1).actualRequest.sourceRef.sourceReadOrdinal,lastConfirmedEpoch=fixes.at(-1).actualRequest.sourceRef.epoch,lastConfirmedMap=fixes.at(-1).actualReply.numericalMap,lastConfirmedWorker=fixes.at(-1).actualReply.worker;
   if(spec.motion==='continuous')await page.evaluate(()=>window.__browserGaugeQA.waitForStage('future',500));
   else await move(page,[.5,.14,.03],'future-projection',1000);
   await page.waitForFunction(({lastConfirmedOrdinal,lastConfirmedEpoch,lastConfirmedMap,lastConfirmedWorker,continuous})=>{const rows=window.__browserGaugeQA.rows;return rows.some(r=>r.direction==='response'&&r.worker===lastConfirmedWorker&&r.conditionalPlan?.status==='conditional-projection'&&window.__h10Map.qualifiedMapReply(r)&&window.__h10Map.sameNumericalMap(lastConfirmedMap,r.numericalMap)&&r.currentSource?.epoch===lastConfirmedEpoch&&r.currentSource?.sourceReadOrdinal>lastConfirmedOrdinal&&rows.some(q=>q.direction==='request'&&q.op==='frame'&&q.worker===r.worker&&q.id===r.id&&(!continuous||q.authoredPhase==='future')));},{lastConfirmedOrdinal,lastConfirmedEpoch,lastConfirmedMap,lastConfirmedWorker,continuous:spec.motion==='continuous'},{timeout:5000});
   await page.getByLabel('Recent experimental camera estimate',{exact:true}).waitFor();result.projectionExercised=true;
   await page.screenshot({path:path.join(output,spec.name+'-actual-projection.png')});
  }else{
   result.projectionExercised=false;
   result.availability=threeFixesCaptured?'NEGATIVE: three fixes captured but actual conditional registration was not accepted; see original third-reply reason':'NEGATIVE: three genuine current Worker-owned fixes unavailable; integration PASS must not become numerical PASS';
  }
  const location=page.getByRole('button',{name:/^Location(?:\s|$)/});result.controlLatencyMs=[];
  for(let i=0;i<2;i++){const before=performance.now(),expected=await location.getAttribute('aria-expanded')==='true'?'false':'true';await location.click();assert.equal(await location.getAttribute('aria-expanded'),expected);const ms=performance.now()-before;result.controlLatencyMs.push(ms);assert(ms<1000,'actual control response under1s during tracking');}
  result.browsing=await browseAndLink(page);await expand(page);
  if(spec.lifecycle){
   await page.getByRole('button',{name:'I am here',exact:true}).click();await page.getByLabel('I moved to a different physical level',{exact:true}).check();const p=await point(page);await page.mouse.click(p.x,p.y);await page.getByTestId('physical-location-picker').waitFor({state:'detached'});
   const levelStart=(await trace(page)).rows.filter(x=>x.direction==='request'&&x.op==='level');assert(levelStart.length>=2,'explicit physical level command');result.physicalLevelCommands=levelStart.map(x=>({id:x.id,level:x.level}));
   await page.waitForTimeout(250);assert.equal((await last(page)).response.planState.anchorCount,0);result.levelReset=true;
   const q=await trace(page),n=q.rows.length;await page.getByRole('button',{name:'QA asset revision',exact:true}).click();
   await page.waitForFunction(n=>window.__browserGaugeQA.rows.slice(n).some(x=>x.direction==='response'&&x.reason==='browser-registration-reset'),n);
   const reset=(await trace(page)).rows.slice(n).find(x=>x.direction==='response'&&x.reason==='browser-registration-reset');assert.equal(reset.planState.anchorCount,0);result.assetReset=reset;

  }
  result.pauseTerminated=await stop(page);await resumeStart(page);
  const sourceWorker=(await last(page)).worker.index;await page.evaluate(()=>window.__browserGaugeQA.sourceEnded());await page.waitForFunction(i=>window.__browserGaugeQA.workers[i].terminated,sourceWorker);assert.equal(await page.getByLabel('Recent experimental camera estimate',{exact:true}).count(),0);result.sourceLossTerminated=sourceWorker;
  // Stop the motion side of the actual check before a new camera capture.
  const stopCheck=page.getByRole('button',{name:'Stop camera + motion check',exact:true});if(await stopCheck.isVisible())await stopCheck.click();await start(page);
  if(spec.lifecycle){
   const ownerBefore=(await last(page)).worker.index;await page.getByRole('button',{name:'QA owner',exact:true}).click();await page.waitForFunction(i=>window.__browserGaugeQA.workers[i].terminated,ownerBefore);await initialFix(page);const ownerAfter=await start(page);assert.equal(ownerAfter.response.owner.ownerId,'authored-owner-b');result.ownerChange={retired:ownerBefore,newWorker:ownerAfter.worker.index,ownerId:ownerAfter.response.owner.ownerId};
   const activeBefore=ownerAfter.worker.index;await page.getByRole('button',{name:'QA active',exact:true}).click();await page.waitForFunction(i=>window.__browserGaugeQA.workers[i].terminated,activeBefore);assert.equal(await page.getByRole('button',{name:/^Location(?:\s|$)/}).count(),0);await page.getByRole('button',{name:'QA active',exact:true}).click();await initialFix(page);await start(page);result.disabledRetired=activeBefore;
  }
  const readonlyWorker=(await last(page)).worker.index;await page.getByRole('button',{name:spec.lifecycle?'QA readonly':'Toggle readonly fixture',exact:true}).click();await page.waitForFunction(i=>window.__browserGaugeQA.workers[i].terminated,readonlyWorker);
  const readonlyLocationCount=await page.getByRole('button',{name:/^Location(?:\s|$)/}).count(),readonlyEstimateCount=await page.getByLabel('Recent experimental camera estimate',{exact:true}).count();result.readonlyRetired=readonlyWorker;
  await page.screenshot({path:path.join(output,spec.name+'-readonly.png')});const finalHealth=await inspectHealth(page);
  // Freeze the original trace/timer measurement before export. Serialization
  // cannot extend its tick window or hide a previously observed long gap.
  const q=await trace(page);result.mainEnd=await page.evaluate(()=>performance.now());const ticks=q.ticks.filter(x=>x>=result.mainStart&&x<=result.mainEnd),gaps=ticks.slice(1).map((x,i)=>x-ticks[i]);result.mainTickWindow={samples:ticks.length,maxGapMs:Math.max(...gaps),authority:'actual50ms main timer during authored camera/realWorker, cloud only'};
  await preserveInputLedger(page,spec,result);
  assert.equal(readonlyLocationCount,0);assert.equal(readonlyEstimateCount,0);assertHealth(finalHealth);
  assert.equal(q.overflow,false);assert.equal(q.inputLedger.complete,true,'literal authored Worker input capture complete');assert.deepEqual(q.violations,[]);assert(q.workers.some(x=>x.gauge),'actual Worker constructor');assert(q.rows.some(x=>x.direction==='response'&&x.currentSource),'actual Worker ran source frames');
  assert(nativeWorkers.some(x=>x.genuinePlaywrightWorkerEvent&&x.realm?.workerGlobalScope===true&&x.realm?.documentType==='undefined'),'genuine dedicated Worker realm observed');
  assert(ticks.length>10&&result.mainTickWindow.maxGapMs<1000,'main controls/timers remain responsive');
  result.safeDiagnostics=aggregate(q);assert.equal(result.inputLedger.complete,true,'complete authored input ledger');result.traceFile=spec.name+'-camera-worker.json';publish(result.traceFile,q);result.reasonCounts={};for(const row of q.rows.filter(x=>x.direction==='response'))result.reasonCounts[row.reason]=(result.reasonCounts[row.reason]??0)+1;
  assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.deepEqual(consoleErrors,[]);assert.deepEqual(warnings,[]);result.state='passed';
 }catch(e){failure=e;result.state='failed';result.failure=String(e.stack||e).slice(0,12000);
  // Retain inputs before potentially expensive failure screenshots/full traces.
  if(!result.inputLedgerExportAttempted){await page.evaluate(()=>window.__browserGaugeQA?.close()).catch(()=>{});await page.waitForFunction(()=>window.__browserGaugeQA.workers.every(w=>!w.gauge||w.terminated),{},{timeout:2500}).catch(()=>{});try{await preserveInputLedger(page,spec,result);}catch{}}
  await page.screenshot({path:path.join(output,spec.name+'-failed.png')}).catch(()=>{});const q=await trace(page).catch(()=>null);if(q){result.traceFile=spec.name+'-partial.json';publish(result.traceFile,q);}}
 finally{
  await page.evaluate(()=>window.__browserGaugeQA?.close()).catch(()=>{});
  if(!result.inputLedgerFile&&!result.inputLedgerExportAttempted){await page.waitForFunction(()=>window.__browserGaugeQA.workers.every(w=>!w.gauge||w.terminated),{},{timeout:2500}).catch(()=>{});}
  try{await preserveInputLedger(page,spec,result);}catch(e){result.inputLedgerCaptureFailure=String(e?.name??'UNKNOWN');if(!failure){failure=e;result.state='failed';result.failure='authored input ledger could not be preserved';}}
  const settled=await Promise.allSettled(assetTasks);for(const x of settled)if(x.status==='rejected')assetFailures.push(String(x.reason).slice(0,500));result.workerAssets=assets;result.assetObservationFailures=assetFailures;
  result.emittedNoticeCoverage=Object.fromEntries(Object.keys(expectedNotices).map(sha=>[sha,assets.filter(x=>x.containsFullNotices?.[sha]).map(x=>x.path)]));
  if(!failure){try{assert.deepEqual(assetFailures,[],'all emitted script observations settled');for(const [sha,paths]of Object.entries(result.emittedNoticeCoverage))assert(paths.length>0,'full notice bytes occur in actual emitted HTTP script: '+sha);}catch(e){failure=e;result.state='failed';result.failure=String(e.stack||e).slice(0,12000);}}
 result.nativeWorkers=nativeWorkers;result.requests=requests;result.blocked=blocked;result.errors=errors;result.consoleErrors=consoleErrors;result.expectedPlatformDiagnostics=platformDiagnostics;result.warnings=warnings;
  try{await context.close();result.contextClosed=true;}catch(e){cleanupErrors.push('context:'+String(e));result.contextClosed=false;}publish('progress.json',cases);
 }
 if(failure)throw failure;
}
(async()=>{let browser,fatalFailure;let caseFailures=[];const specs=[
 {name:'endpoint-held-control',route:'/dev/browser-gauge-actual-viewer',registration:true,lifecycle:true,motion:'endpoint-held'},
 {name:'continuous-motion-real-viewer',route:'/dev/browser-gauge-actual-viewer',registration:true,lifecycle:true,motion:'continuous'}];
 try{await prepareNotices();browser=await chromium.launch({executablePath:process.env.WALKTHU_CHROMIUM_EXECUTABLE,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});publish('browser-version.json',{version:browser.version()});
 caseFailures=await runIndependentCases(specs,spec=>one(browser,spec));
 }catch(e){fatalFailure=String(e.stack||e).slice(0,12000);}finally{if(browser)try{await browser.close();}catch(e){cleanupErrors.push('browser:'+String(e));}}
 const passed=!fatalFailure&&!caseFailures.length&&!cleanupErrors.length&&cases.length===2&&cases.every(x=>x.state==='passed'&&x.contextClosed);
 publish('results.json',{schema:'walkthu-browser-gauge-real-worker-viewer/v1',passed,plannedCaseNames:specs.map(x=>x.name),startedCases:cases.length,cases,caseFailures,cleanupErrors,failure:fatalFailure??null,authority:'authored camera→real extraction/controller/emittedWorker/actualviewer only; not hardware/phone accuracy or user reaction timing'});
 console.log(JSON.stringify({passed,cases:cases.length,output}));process.exitCode=passed?0:1;
})();
