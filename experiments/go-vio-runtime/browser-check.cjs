/* One authored browser-realm transport/WASM check; never stock Go/WKWebView evidence. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_PATH||'/workspace/Survey/node_modules/playwright');
(async()=>{
 let browser;const started=performance.now();const ceiling=setTimeout(()=>{process.stderr.write('Browser check exceeded60s\n');process.exit(124)},60000);
 try{
  browser=await chromium.launch({headless:true});const context=await browser.newContext({offline:true,serviceWorkers:'block'});const page=await context.newPage();
  await page.setContent('<!doctype html><title>Authored VIO contract conformance</title><iframe id="local" sandbox="allow-scripts allow-same-origin"></iframe>');
  const contract=fs.readFileSync(path.join(__dirname,'contract.cjs'),'utf8');await page.addScriptTag({content:contract});
  const frame=page.frames().find(f=>f!==page.mainFrame());await frame.addScriptTag({content:contract});
  await frame.evaluate(()=>{
   const receipt=()=>({id:'browser-child-performance',epoch:'child-1',value:performance.now(),unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null});
   const gate=GoVioContract.createConsumptionGate({sessionId:'authored',epoch:'child-1',nowReceiptClock:receipt,consume:async records=>{
    const wasm=await GoVioContract.probeWasm();if(wasm.result!==42)throw Error('WASM-add-failed');
    // Authored stand-in consumer acknowledges exact inputs; no VIO algorithm runs.
    return records.map(r=>r.ordinal);
   }});
   window.addEventListener('message',async event=>{if(event.source!==parent)return;const result=await gate.receive(event.data);parent.postMessage(JSON.stringify({result,wasm:await GoVioContract.probeWasm(),crossOriginIsolated,sharedArrayBuffer:typeof SharedArrayBuffer}), '*')});
  });
  const observed=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const iframe=document.getElementById('local');const timeout=setTimeout(()=>reject(Error('No authored frame acknowledgement')),10000);
   const raw={id:'native-imu-clock',epoch:'native-1',value:'1234567890123456789',unit:'ns',semantics:'acquisition',mappedSessionMs:null,mappingErrorMs:null};
   const receipt={id:'hermes-receipt-placeholder',epoch:'parent-1',value:10,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null};
   const input={kind:'vio-imu-input-v1',sessionId:'authored',epoch:'child-1',sequence:0,records:[{ordinal:0,signal:'acceleration',sourceFrameId:'reported-device-frame',sourceClock:raw,receiptClock:receipt,vector:[0,0,9.80665],unit:'m/s2',gravityIncluded:true,nativeBuildId:null}]};
   window.addEventListener('message',function listener(event){if(event.source!==iframe.contentWindow)return;clearTimeout(timeout);window.removeEventListener('message',listener);resolve(JSON.parse(event.data))});
   iframe.contentWindow.postMessage(GoVioContract.encode(input),'*');
  }));
  assert.equal(observed.result.ok,true);assert.equal(observed.wasm.result,42);assert.equal(observed.result.consumed[0].sourceClock.value,'1234567890123456789');assert.equal(observed.result.consumed[0].sourceClock.mappedSessionMs,null);assert.equal(observed.result.metricPose,null);
  assert.equal(observed.result.bridgeReceiptClock.id,'browser-child-performance');assert.equal(observed.result.acquisitionTimeAlignment,'unknown');
  const result={evidence:'authored cloud Chromium parent/iframe postMessage and i32 WASM add; no actual React Native, Hermes, WKWebView, Go, camera or VIO execution',browser:await browser.version(),durationMs:performance.now()-started,wasm:observed.wasm,rawNanosecondStringPreserved:true,sourceFrameAndClockPreserved:true,receiptClockSeparate:true,ingestionSeparateFromExplicitConsumption:true,noPose:true,noImageTransport:true,externalNetworkDisabled:true,crossOriginIsolated:observed.crossOriginIsolated,sharedArrayBuffer:observed.sharedArrayBuffer,contractSha256:crypto.createHash('sha256').update(contract).digest('hex')};
  fs.writeFileSync(process.argv[2]||path.join(__dirname,'results/browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
 }finally{clearTimeout(ceiling);if(browser)await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
