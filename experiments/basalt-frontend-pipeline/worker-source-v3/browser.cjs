// MIT. Exact experimental target in actual Chromium Workers; provided public source only.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const{spawn}=require('node:child_process');const{pathToFileURL}=require('node:url');
const{createDurableInbox}=require('./inbox.cjs');
const{createSourceRoute}=require('./source-route.cjs');
const HERE=__dirname,COUNTS={nominal:201,prefix:101,empty:1,frozen:2},hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const[assetDir,folder,planFile]=process.argv.slice(2);const plan=JSON.parse(fs.readFileSync(planFile)),asset=JSON.parse(fs.readFileSync(path.join(assetDir,'manifest.json')));
const r={status:'pending',expectedTransactions:305,completed:0,unknown:305,cases:Object.fromEntries(Object.entries(COUNTS).map(([k,v])=>[k,{status:'not-executed',expected:v,completed:0,candidates:0,emitted:0,sourceRejected:0}])),numericalParity:asset.numericalParity,nativeQualified:false,geometricVerification:null,liveLatencyQualified:false};
const save=()=>fs.writeFileSync(path.join(folder,'browser.json'),JSON.stringify(r,null,2)+'\n');let browser=null,server=null,producer=null,activeInbox=null,activePath=null,sourceRoute=null;
const logical=v=>Array.isArray(v)?v.map(logical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).filter(([k])=>!['emission_steady_ns','receipt_steady_ns','emissionSteadyNs','receiptSteadyNs'].includes(k)).map(([k,v])=>[k,logical(v)])):v;
const guard=()=>{for(const p of [...plan.inputs,...asset.inputs,...asset.outputs])if(fs.statSync(p.path).size!==p.bytes||hash(fs.readFileSync(p.path))!==p.sha256)throw Error('source-or-asset-changed');const bytes=fs.readdirSync(folder,{recursive:true,withFileTypes:true}).filter(p=>p.isFile()).reduce((n,p)=>n+fs.statSync(path.join(p.parentPath??p.path,p.name)).size,0);if(bytes>128*1024**2)throw Error('aggregate-output-cap');};
async function closeProducer(){if(!producer)return;const child=producer;producer=null;if(child.exitCode===null){child.kill('SIGTERM');await Promise.race([new Promise(res=>child.once('close',res)),new Promise(res=>setTimeout(res,1000))]);}if(child.exitCode===null){child.kill('SIGKILL');await new Promise((res,rej)=>{const timer=setTimeout(()=>rej(Error('producer-cleanup-unknown')),1000);child.once('close',()=>{clearTimeout(timer);res();});});}return{exitCode:child.exitCode,signalCode:child.signalCode};}
async function main(){
 fs.mkdirSync(folder,{recursive:false});save();guard();
 const{Reader}=await import(pathToFileURL(path.resolve(HERE,'../../jsfeat-device-profiles/frontend.mjs')).href);const{chromium}=require('/workspace/Survey/node_modules/playwright');
 const mime={'.wasm':'application/wasm','.js':'text/javascript','.html':'text/html'};const whitelist=new Map(asset.outputs.filter(p=>['worker.js','frontend.wasm','backend.wasm','index.html','page.js'].includes(path.basename(p.path))).map(p=>['/'+path.basename(p.path),p]));
 server=http.createServer((req,res)=>{if(sourceRoute?.receive(req,res))return;if(activeInbox&&req.url===activePath){activeInbox.receive(req,res);return;}if(req.method!=='GET'||!whitelist.has(req.url)){res.writeHead(405);res.end();return;}const p=whitelist.get(req.url),b=fs.readFileSync(p.path);if(hash(b)!==p.sha256){res.writeHead(500);res.end();return;}res.writeHead(200,{'content-type':mime[path.extname(p.path)],'content-length':b.length,'cache-control':'no-store','x-content-type-options':'nosniff'});res.end(b);});
 await new Promise(res=>server.listen(0,'127.0.0.1',res));const origin='http://127.0.0.1:'+server.address().port;
 for(const[name,count]of Object.entries(COUNTS)){
  const summary=r.cases[name];summary.status='started';summary.startedUtc=new Date().toISOString();save();guard();let context=null,page=null,pipelineStopped=false,clean=true,lastRpcId=0;const caseDir=path.join(folder,name);fs.mkdirSync(caseDir);activeInbox=createDurableInbox(caseDir);sourceRoute=createSourceRoute();activePath='/inbox/'+crypto.randomUUID();activeInbox.expect({id:1,action:'init',index:null});const before=performance.now();
  try{
   browser=await chromium.launch({headless:true,timeout:15000,args:['--no-sandbox','--disable-dev-shm-usage','--disk-cache-size=1048576','--media-cache-size=1048576']});context=await browser.newContext();page=await context.newPage();page.setDefaultTimeout(15000);const errors=[];summary.pageErrors=errors;page.on('pageerror',e=>errors.push(String(e.message).slice(0,256)));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
   await page.goto(origin+'/index.html',{waitUntil:'load'});summary.init=await page.evaluate(researchInbox=>window.startFlow({researchInbox}),origin+activePath);lastRpcId=summary.init.id;const initFooter=await page.evaluate(id=>window.waitFlowDurable(id),lastRpcId);activeInbox.finish(initFooter);summary.initDurable=true;save();
   const log=fs.openSync(path.join(folder,name+'-producer.txt'),'wx');producer=spawn(plan.runtime.python.path,[path.resolve(HERE,'../producer.py'),name],{stdio:['pipe','pipe',log],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1',MKL_NUM_THREADS:'1',NUMEXPR_NUM_THREADS:'1',OPENCV_FOR_THREADS_NUM:'1'}});fs.closeSync(log);let ackError=null;producer.stdin.on('error',e=>{ackError=e;});const reader=new Reader(producer.stdout);
   summary.productCompletions=0;summary.acknowledged=0;
   for(let i=0;i<count;i++){
    if(performance.now()-before>(name==='nominal'||name==='prefix'?150000:30000))throw Error('fixed-case-whole-cap');
    const n=(await reader.exact(4)).readUInt32LE();if(n<1||n>16384)throw Error('bounded-producer-header');const header=JSON.parse((await reader.exact(n)).toString());if(header.source_camera_index!==i||header.bytes!==76800||header.control!==name||header.source_image_sha256!==plan.sourceImages[i])throw Error('fixed-source-prefix');const pixels=await reader.exact(76800);if(hash(pixels)!==header.transformed_pixels_sha256)throw Error('source-pixel-identity');
    activeInbox.expect({id:lastRpcId+1,action:'frame',index:i,header});
    const source=sourceRoute.publish(header,pixels,origin);
    const response=await page.evaluate(source=>window.processFlow(source),source);
    lastRpcId=response.id;summary.productCompletions++;save();
    const footer=await page.evaluate(id=>window.waitFlowDurable(id),response.id);
    const record=activeInbox.finish({...footer,pageReceiptMs:response.pageReceiptMs,pageTimeOrigin:response.pageTimeOrigin,rpcWallMs:response.rpcWallMs,pageFrameWallMs:response.pageFrameWallMs});
    // Full row+ordered trace+owned durable footer are fsynced before source ACK.
    sourceRoute.finish(i);summary.completed++;r.completed++;r.unknown--;summary.emitted+=Number(record.row.output!==null);summary.sourceRejected+=Number(record.row.provider.reason==='source-failure-reset-required');summary.candidates+=Number(record.row.provider.candidate!==null);summary.maximumRpcMs=Math.max(summary.maximumRpcMs??0,response.rpcWallMs);summary.maximumFrameMs=Math.max(summary.maximumFrameMs??0,response.pageFrameWallMs);save();if(ackError)throw ackError;await new Promise((res,rej)=>producer.stdin.write('A',e=>e?rej(e):res()));summary.acknowledged++;save();
   }
   const child=producer;const terminal=await Promise.race([new Promise(res=>{if(child.exitCode!==null)return res(child.exitCode);child.once('close',res);}),new Promise((_,rej)=>setTimeout(()=>rej(Error('producer-exit-deadline')),3000))]);if(terminal!==0)throw Error('producer-exit');producer=null;
   activeInbox.expect({id:lastRpcId+1,action:'dispose',index:null});summary.shutdown=await page.evaluate(()=>window.stopFlow());if(summary.shutdown.footer)activeInbox.finish(summary.shutdown.footer);pipelineStopped=true;if(!summary.shutdown.workerTerminated||summary.shutdown.pending||summary.shutdown.error)throw Error('worker-disposal-proof');if(!summary.shutdown.uiGatePassed)throw Error('unchanged-ui-heartbeat-gate');if(errors.length)throw Error('page-error');summary.status='passed';
  }catch(error){summary.status='failed';summary.error=String(error.message).slice(0,512);}
  finally{
   try{summary.producerCleanup=await closeProducer();}catch(e){clean=false;summary.producerCleanupError=String(e.message);}
   if(page&&!pipelineStopped)try{if(activeInbox.snapshot().currentFinished)activeInbox.expect({id:lastRpcId+1,action:'dispose',index:null});summary.shutdown=await page.evaluate(()=>window.stopFlow());if(summary.shutdown.footer)activeInbox.finish(summary.shutdown.footer);pipelineStopped=true;}catch(e){summary.stopError=String(e.message).slice(0,256);}
   try{await context?.close();await browser?.close();browser=null;summary.browserClosed=true;}catch(e){clean=false;summary.browserCloseError=String(e.message);}
   if(!pipelineStopped||summary.shutdown?.workerTerminated!==true||summary.shutdown?.pending!==false)clean=false;
   try{const until=performance.now()+1000;while(activeInbox.snapshot().receiving&&performance.now()<until)await new Promise(res=>setTimeout(res,10));summary.inbox=activeInbox.close();activeInbox=null;activePath=null;}catch(e){clean=false;summary.inboxCleanupError=String(e.message);}
   summary.sourceRoute=sourceRoute.close();sourceRoute=null;summary.wholeWallMs=performance.now()-before;summary.strictLocalCleanup=clean;summary.missing=count-summary.completed;guard();save();
  }
  if(!clean)throw Error('strict-cleanup-required-before-next-case');
 }
 if(r.cases.nominal.completed===201&&r.cases.prefix.completed===101){
  const full=fs.readFileSync(path.join(folder,'nominal/raw.jsonl'),'utf8').trim().split('\n'),prefix=fs.readFileSync(path.join(folder,'prefix/raw.jsonl'),'utf8').trim().split('\n');let exact=0;
  for(let i=0;i<101;i++){const a=JSON.parse(full[i]),b=JSON.parse(prefix[i]);delete a.input.control;delete b.input.control;if(JSON.stringify(logical(a))===JSON.stringify(logical(b)))exact++;}r.causalPrefix={expected:101,exact,passed:exact===101,onlyExcludedFields:['input.control','actual host receipt/emission fields']};
 }
 r.referenceComparison={expected:305,exact:0,complete:false,onlyExcludedFields:['actual host receipt/emission fields']};
 for(const[name,count]of Object.entries(COUNTS)){
  const current=fs.readFileSync(path.join(folder,name+'/raw.jsonl'),'utf8').trim().split('\n').filter(Boolean),prior=fs.readFileSync(plan.oldRaw[name].path,'utf8').trim().split('\n');
  if(current.length!==count||prior.length!==count)continue;
  for(let i=0;i<count;i++)if(JSON.stringify(logical(JSON.parse(current[i])))===JSON.stringify(logical(JSON.parse(prior[i]))))r.referenceComparison.exact++;
 }
 r.referenceComparison.complete=r.referenceComparison.exact===305;
 r.status=Object.values(r.cases).every(v=>v.status==='passed')&&r.causalPrefix?.passed&&r.referenceComparison.complete?'passed':'failed';guard();save();
}
main().catch(e=>{r.status='failed';r.error=String(e.message).slice(0,512);save();}).finally(async()=>{try{await closeProducer();await browser?.close();await new Promise(res=>server?server.close(res):res());}catch(e){r.status='failed';r.finalCleanupError=String(e.message);}save();console.log(JSON.stringify(r));process.exitCode=r.status==='passed'?0:1;});
