// Original MIT. Production static Worker; actual unchanged canonical JSfeat + actual compiled Basalt.
import * as host from './host-observed-binary.ts';
import { loadPinnedModule } from '../public-worker-vio/module-loader.mjs';
import { createNativeProfile } from './profile.mjs';
import { createNativePipeline } from './pipeline.mjs';
import { copyData } from './data.mjs';
import { ARTIFACT, verifyOriginalConfig } from './artifact.mjs';
import { createBasaltProviderState } from 'walkthu-basalt-provider-state';
let pipeline=null,busy=false,closed=false;
const phase=(stage,fields={})=>postMessage({phase:{stage,nowMs:performance.now(),timeOrigin:performance.timeOrigin,realm:'worker',...fields}});
self.onmessage=async event=>{
 const m=event.data;
 if(closed)return;
 if(busy){closed=true;postMessage({id:m?.id,error:'native-worker-one-flight'});return;}
 busy=true;
 try {
  if(!Number.isSafeInteger(m?.id)||m.id<0)throw Error('native-rpc-id');let result;
  if(m.action==='init') {
   if(pipeline)throw Error('native-worker-no-reinitialization');const p=copyData(m.payload,262144);
   if(p.moduleBytes!==ARTIFACT.moduleBytes||p.moduleSha256!==ARTIFACT.moduleSha256)throw Error('unchanged-reactor-artifact-required');await verifyOriginalConfig(p.configText);
   const profile=createNativeProfile(p.cameraPrior,p.declaration,p.configText);
   const module=await loadPinnedModule({url:p.moduleUrl,origin:self.location.origin,expectedBytes:p.moduleBytes,expectedSha256:p.moduleSha256,maximumMs:5000},phase);
   pipeline=await createNativePipeline(profile,host,module,phase,createBasaltProviderState);result={ready:true,nativeQualified:false,metricPose:null};
  }else if(m.action==='process') {
   if(!pipeline)throw Error('native-worker-not-ready');result=pipeline.process(copyData(m.payload,524288));
   // Backend diagnostic coordinates remain inside this worker. No telemetry/journal path.
   if(result.localOnly)delete result.localOnly;
  }else if(m.action==='dispose') {
   if(!pipeline)throw Error('native-worker-not-ready');result=pipeline.dispose();pipeline=null;closed=true;
  }else throw Error('native-worker-action');
  postMessage({id:m.id,result});
 }catch(error){closed=true;postMessage({id:m?.id,error:String(error?.message||error).slice(0,256)});}
 finally{busy=false;}
};
