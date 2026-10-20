/* Exercises the actual H10 instrumentation with native Chromium Worker events.
 * Worker reply and point classifier are scheduler-only stubs, not pose evidence. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const cameraPath='docs/research/browser-gauge-actual-viewer/harness-v10/camera-input.cjs';
const ledgerPath='docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs';
const candidate=fs.readFileSync(path.join(root,cameraPath),'utf8');
const baseline=cp.execFileSync('git',['show','ebd73b3c:'+cameraPath],{cwd:root,encoding:'utf8'});
const ledger=fs.readFileSync(path.join(root,ledgerPath),'utf8');
const hash=text=>crypto.createHash('sha256').update(text).digest('hex');
const {chromium}=require(process.env.WALKTHU_PLAYWRIGHT_MODULE||'playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.WALKTHU_CHROMIUM});
 const results=[];
 try{
  for(const [name,body,mode,expected] of [
   ['old-microtask-before-controller',baseline,'eligible',false],
   ['new-task-after-controller',candidate,'eligible',true],
   ['new-task-stale-source-refused',candidate,'stale',null],
   ['new-task-expired-arm-refused',candidate,'expired',null],
  ]){
   const page=await browser.newPage();
   try{
    await page.route('https://h10-order.invalid/**',route=>route.fulfill({contentType:'text/html',body:'<div data-testid="viewer-viewport"><div data-page-key="fixture-pdf:0" data-page-source-width="100" data-page-source-height="100"><button data-testid="physical-location-picker">fix</button></div></div>'}));
    await page.goto('https://h10-order.invalid/');
    await page.evaluate(source=>{const module={exports:{}};new Function('module',source)(module);window.__h10InputLedger=module.exports;window.__h10Map={qualifiedMapReply:()=>true};window.__h10ClassifyPoint=()=>({ready:true});},ledger);
    await page.addScriptTag({content:body});
    const result=await page.evaluate(async mode=>{
     const qa=window.__browserGaugeQA,clicks=[];let consumed=false;
     const picker=document.querySelector('[data-testid="physical-location-picker"]');picker.addEventListener('click',()=>clicks.push({controllerConsumed:consumed}));
     const url=URL.createObjectURL(new Blob(['onmessage=e=>postMessage(e.data)'],{type:'text/javascript'})),worker=new Worker(url);
     worker.onmessage=()=>{consumed=true;};
     try{
      const pending=qa.armFix(10,10);
      if(mode==='expired')await new Promise(r=>setTimeout(r,3100));
      worker.postMessage({protocol:'walkthu-browser-camera-gauge-worker/v1',canConfirmCurrent:true,currentSource:{receiptPerformanceMs:performance.now()-(mode==='stale'?1001:0)},metricScale:null,positionM:null,physicalUp:null,walkingHeadingRad:null,calibrationQualified:false,hardwareQualified:false,sourceQualified:false});
      const fix=await pending;
      await new Promise(r=>setTimeout(r,30));
      return {dispatched:fix.dispatched,clicks,controllerEventuallyConsumed:consumed,armTimeoutMs:qa.rows.find(r=>r.direction==='authored-fix-arm').timeoutMs,violations:qa.violations.length};
     }finally{worker.terminate();URL.revokeObjectURL(url);qa.close();}
    },mode);
    assert.equal(result.armTimeoutMs,3000);assert.equal(result.violations,0);assert.equal(result.controllerEventuallyConsumed,true);
    assert.deepEqual(result.clicks,expected===null?[]:[{controllerConsumed:expected}]);assert.equal(result.dispatched,expected!==null);
    results.push({name,passed:true,...result});
   }finally{await page.close();}
  }
 }finally{await browser.close();}
 console.log(JSON.stringify({schema:'walkthu-h10-native-listener-regression/v1',baselineSha256:hash(baseline),candidateSha256:hash(candidate),ledgerSha256:hash(ledger),results,authority:'Actual H10 instrumentation and native Chromium event ordering; stub reply/classifier do not qualify estimator, geometry, app registration, hardware or phone accuracy.'},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
