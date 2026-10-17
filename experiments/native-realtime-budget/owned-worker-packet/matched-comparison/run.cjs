// SPDX-License-Identifier: MIT
// Actual packaged Window/string bridge/URL Worker/frontend/backend comparison.
// Offline retained authored inputs. No live-source/camera or phone claim.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const [planFile,output]=process.argv.slice(2),plan=JSON.parse(fs.readFileSync(planFile)),ROOT=plan.sourceRoot,HERE=__dirname;
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
fs.mkdirSync(output);const out=path.resolve(output),result={schema:'owned-worker-matched-authored-result/v1',status:'running',scheduledContexts:12,scheduledProcessCalls:16,attemptedProcessCalls:0,fulfilledProcessCalls:0,sourceKind:'sealed-authored-packets-only',acquiredSamples:0,nativeQualified:false,physicalAccuracy:null,metricPose:null,cells:[]};
let browser;const servers=[],raw=path.join(out,'external-authored-records.jsonl');let rawBytes=0;
const record=row=>{const text=JSON.stringify(row)+'\n';rawBytes+=Buffer.byteLength(text);if(rawBytes>16*1024**2)throw Error('matched-external-output-cap');fs.appendFileSync(raw,text);};
const save=()=>fs.writeFileSync(path.join(out,'result.json'),JSON.stringify(result,null,2)+'\n');save();
const load=(row,cap)=>{if(row.bytes>cap)throw Error('matched-input-file-cap');const bytes=fs.readFileSync(row.path);if(bytes.length!==row.bytes||digest(bytes)!==row.sha256)throw Error('matched-sealed-input-changed');return bytes;};
// Parsed source comes only from hash-admitted JSON; setup freeze is outside all
// process timings and identical for both methods. Only fresh owner clones enter.
const immutable=v=>{if(v&&typeof v==='object'){for(const child of Object.values(v))immutable(child);Object.freeze(v);}return v;};
async function main(){
 const rules=await import(pathToFileURL(path.join(HERE,'contract.mjs')).href),esbuild=require(path.join(ROOT,'node_modules/esbuild/lib/main.js')),{chromium}=require('/workspace/Survey/node_modules/playwright');
 if(plan.status!=='prepared-unexecuted-await-root-lease'||plan.order.join()!==rules.METHODS.join()||plan.maxRpcMs!==900||plan.maxInitMs!==5000)throw Error('matched-frozen-scope');
 const seal=JSON.parse(load(plan.seal,256*1024));if(seal.status!=='sealed-original-authored-inputs'||seal.packetCount!==4||seal.profileCount!==3||seal.packetsReconstructed!==false)throw Error('matched-unsealed-source');
 const cases=seal.cases,expected=[['diagnostic160-wall',2],['tracking240-wall',1],['diagnostic160-held450',1]];
 if(JSON.stringify(cases.map(c=>[c.id,c.packets.length]))!==JSON.stringify(expected))throw Error('matched-all-denominators');
 const implementations={};
 for(const method of ['oldcopy','receiveowned']){
  const spec=plan.packages[method],manifestBytes=fs.readFileSync(path.join(spec.directory,'manifest.json'));
  if(digest(manifestBytes)!==spec.manifestSha256)throw Error('matched-package-manifest');
  const manifest=JSON.parse(manifestBytes);if(manifest.protocol!=='walkthu-generic-original-flow-native-worker-assets/v1'||Object.keys(manifest.files).length!==9)throw Error('matched-package-schema');
  const software=path.join(ROOT,'experiments/basalt-generic-native-worker/software-artifact.mjs'),softwareBytes=fs.readFileSync(software,'utf8');
  const validatorText=rules.bridgeSourceForProcessing(softwareBytes,spec.processingSha256),bundle=path.join(out,method+'-actual-bridge.mjs');
  // Mechanical identity-only RN validator selection; actual factory body and
  // both packaged hosts/Workers/numerical assets remain unchanged.
  const built=await esbuild.build({stdin:{contents:"export{createOriginalFlowBridgeBinding,createNativeFlowBridgeFactory}from './experiments/basalt-generic-native-worker/native-worker-host/bridge-factory.mjs';",resolveDir:ROOT},outfile:bundle,bundle:true,platform:'node',format:'esm',target:'node22',metafile:true,logLevel:'error',plugins:[{name:'exact-package-rn-validator',setup(build){build.onLoad({filter:/software-artifact\.mjs$/},args=>{if(path.resolve(args.path)!==software)throw Error('foreign-validator-path');return{contents:validatorText,loader:'js'};});}}]});
  const admitted=new Map(plan.inputs.map(r=>[path.resolve(r.path),r]));
  for(const filename of Object.keys(built.metafile.inputs)){if(filename==='<stdin>')continue;const file=path.resolve(ROOT,filename),pin=admitted.get(file);if(!pin||digest(fs.readFileSync(file))!==pin.sha256)throw Error('unadmitted-actual-bridge-input');}
  record({kind:'actual-rn-validator-identity-only-derivation',method,originalSourceSha256:digest(softwareBytes),derivedSourceSha256:digest(validatorText),processingSha256:spec.processingSha256,actualBundleSha256:digest(fs.readFileSync(bundle)),inputs:Object.keys(built.metafile.inputs)});
  const port=await import(pathToFileURL(bundle).href);
  const server=http.createServer((req,res)=>{const name=req.url?.slice(1),row=Object.hasOwn(manifest.files,name)?manifest.files[name]:null;if(req.method!=='GET'||!row){res.writeHead(405);res.end();return;}try{const body=fs.readFileSync(path.join(spec.directory,name));if(body.length!==row.bytes||digest(body)!==row.sha256)throw Error('matched-served-body-changed');res.writeHead(200,{'content-type':row.mime,'content-length':body.length,'cache-control':'no-store'});res.end(body);}catch{res.writeHead(500);res.end();}});
  servers.push(server);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});implementations[method]={...spec,...port,origin:'http://127.0.0.1:'+server.address().port};
 }
 browser=await chromium.launch({headless:true,timeout:15000,args:['--no-sandbox','--disable-dev-shm-usage']});
 const usedOwners=new Set(),parity=new Map();
 for(const spec of cases){
  const profileBytes=load(spec.profile,65536),profile=immutable(JSON.parse(profileBytes)),originals=spec.packets.map(r=>immutable(JSON.parse(load(r,524288))));
  for(const original of originals){const old=rules.validateContext(original.imuStartupOwner,profile,rules.OLD_PROCESSING).creationContext;usedOwners.add(old.module_instance_token);usedOwners.add(old.owner_binding);}
  for(let orderIndex=0;orderIndex<plan.order.length;orderIndex++){
   const method=plan.order[orderIndex],impl=implementations[method],cell={id:spec.id,method,orderIndex,status:'running',scheduledProcessCalls:originals.length,calls:[],pageErrors:[]};result.cells.push(cell);save();
   let context,binding,session,activeCall=null;const progress=[];
   try{
    context=await browser.newContext();const page=await context.newPage();page.on('pageerror',e=>cell.pageErrors.push(String(e.message).slice(0,256)));await page.route('**/*',r=>r.request().url().startsWith(impl.origin+'/')?r.continue():r.abort());
    binding=impl.createOriginalFlowBridgeBinding({context:'matched-'+spec.id+'-'+orderIndex,onProgress:p=>{progress.push(p);record({kind:'actual-progress',cell:cell.id,method,orderIndex,callSequence:activeCall,progress:p});}});
    await page.exposeFunction('__matchedReceipt',text=>binding.receive(text));await page.addInitScript(()=>{window.ReactNativeWebView={postMessage:text=>window.__matchedReceipt(text)};});await page.goto(impl.origin+'/native-worker.html');
    await binding.attach(text=>{void page.evaluate(text=>window.dispatchEvent(new MessageEvent('message',{data:text})),text).catch(()=>binding.close('matched-delivery-failed'));});
    const start=performance.now();session=await impl.createNativeFlowBridgeFactory(binding).create(profile);cell.initializeWallMs=performance.now()-start;if(cell.initializeWallMs>=5000)throw Error('matched-original-init5000');
    const owner=rules.validateContext(session.softwareContext,profile,impl.processingSha256),c=owner.creationContext;
    for(const token of [c.module_instance_token,c.owner_binding]){if(usedOwners.has(token))throw Error('matched-owner-not-fresh');usedOwners.add(token);}
    record({kind:'actual-owned-create',cell:cell.id,method,orderIndex,profileSha256:spec.profile.sha256,softwareContext:owner});
    for(let sequence=0;sequence<originals.length;sequence++){
     activeCall=sequence;const original=originals[sequence],originalBefore=rules.canonical(original),packet=rules.bindPacket(original,profile,owner,impl.processingSha256),sourceHash=rules.sourceIdentity(original),call={sequence,status:'attempted',sourceIdentitySha256:sourceHash,originalPacketSha256:spec.packets[sequence].sha256};cell.calls.push(call);result.attemptedProcessCalls++;
     record({kind:'exact-matched-precall',cell:cell.id,method,orderIndex,originalPacketSha256:call.originalPacketSha256,originalOwner:original.imuStartupOwner,currentOwner:owner,packet,sourceIdentitySha256:sourceHash});
     const progressStart=progress.length,before=performance.now();
     try{
      const response=await session.process(packet);call.callerWallMs=performance.now()-before;call.workerPhases=rules.phaseSummary(progress.slice(progressStart));result.fulfilledProcessCalls++;
      record({kind:'actual-response',cell:cell.id,method,orderIndex,sequence,response,callerWallMs:call.callerWallMs,workerPhases:call.workerPhases});
      if(call.callerWallMs>=900)throw Error('matched-original-rpc900');
      if(rules.canonical(original)!==originalBefore||rules.sourceIdentity(packet)!==sourceHash||!rules.sameOwner(packet.imuStartupOwner,owner))throw Error('matched-input-mutated-after-return');
      const normalized=rules.normalizeResponse(response,profile,owner,impl.processingSha256);call.normalizedResponseSha256=rules.sha(rules.canonical(normalized));
      const key=spec.id+':'+sequence;if(parity.has(key)&&parity.get(key)!==call.normalizedResponseSha256)throw Error('matched-response-parity');parity.set(key,call.normalizedResponseSha256);call.status='passed';
     }catch(error){call.status='failed';call.error=String(error.message).slice(0,256);throw error;}finally{activeCall=null;save();}
    }
    cell.checksPassed=cell.calls.length===originals.length&&cell.calls.every(c=>c.status==='passed')&&cell.pageErrors.length===0;
   }catch(error){cell.error=String(error.message).slice(0,256);}finally{
    cell.cleanup=[];
    for(const [name,action]of [['actual-session-dispose',async()=>{if(session){cell.disposal=await session.dispose();if(cell.disposal?.disposed!==true||cell.disposal?.workerTerminationRequested!==true)throw Error('actual-disposal-unconfirmed');}}],['actual-retirement-witness',async()=>{if(binding){cell.retirement=await binding.retirement();if(cell.retirement.abiDisposalConfirmed!==true||cell.retirement.workerTerminationRequested!==true)throw Error('actual-retirement-unconfirmed');}}],['close-binding',async()=>binding?.close('matched-cell-closed')],['close-context',async()=>{if(context)await context.close();cell.contextClosed=true;}]]){
     try{await action();cell.cleanup.push({name,status:'passed'});}catch(error){cell.cleanup.push({name,status:'failed',reason:String(error.message).slice(0,256)});}
    }
    cell.status=cell.checksPassed===true&&!cell.error&&cell.cleanup.every(c=>c.status==='passed')&&cell.contextClosed===true?'passed':'failed';save();
   }
  }
 }
 result.status=result.cells.length===12&&result.attemptedProcessCalls===16&&result.fulfilledProcessCalls===16&&result.cells.every(c=>c.status==='passed')?'passed':'failed';
 result.limits='Offline four retained authored packets, tiny cold-exposed ABBA; no sustained tracking/phone/native acquisition/causal live speedup claim.';
}
main().catch(error=>{result.status='failed';result.error=String(error.message).slice(0,256);}).finally(async()=>{
 try{await browser?.close();result.browserClosed=true;}catch(error){result.status='failed';result.browserCleanupError=String(error.message).slice(0,256);}
 result.serverClosures=[];for(const server of servers){try{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));result.serverClosures.push(true);}catch{result.serverClosures.push(false);result.status='failed';}}
 if(result.browserClosed!==true||result.serverClosures.length!==2||result.serverClosures.some(v=>v!==true))result.status='failed';
 result.rawBytes=rawBytes;if(fs.existsSync(raw))result.rawSha256=digest(fs.readFileSync(raw));save();console.log(JSON.stringify({status:result.status,scheduledContexts:12,scheduledProcessCalls:16,attemptedProcessCalls:result.attemptedProcessCalls,fulfilledProcessCalls:result.fulfilledProcessCalls,passedCells:result.cells.filter(c=>c.status==='passed').length}));process.exitCode=result.status==='passed'?0:1;
});
