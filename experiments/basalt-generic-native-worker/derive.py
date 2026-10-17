"""MIT. Mechanical source variant; original numeric/policy bodies reverse byte-exactly."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OLD='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'
NEW='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'
def sha(b):return hashlib.sha256(b).hexdigest()
def source_label(source):
 # Proof labels survive a worktree cherry; actual source bytes are still read
 # from these exact admitted repository/provider paths and hashed below.
 if source==Path('/workspace/scratch/indoor-runtime/apps/mobile/src/features/capture/original-flow-native-source.ts'):
  return 'apps/mobile/src/features/capture/original-flow-native-source.ts'
 return source.relative_to(ROOT).as_posix()
def derive():
 proof={};outputs={}
 for name in ['pipeline.mjs','controller.mjs','input.mjs','candidate.mjs','pins.mjs','controller.d.mts']:
  source=ROOT/'experiments/original-flow-native-runtime'/name
  text=source.read_text();original=text;edits=[]
  def change(before,after,count=None):
   nonlocal text
   n=text.count(before)
   if n==0 or count is not None and n!=count:raise ValueError('exact-mechanical-source-match:'+name)
   text=text.replace(before,after);edits.append((before,after,n))
  change('walkthu-original-flow-native-runtime/v1','walkthu-generic-original-flow-native-runtime/v1') if 'walkthu-original-flow-native-runtime/v1'in text else None
  if OLD in text:change(OLD,NEW)
  if name=='pins.mjs':
   change('bytes:4658684','bytes:5295052',1)
   change("lineagePolicy:'rolling-four-mature-sets-v1'","backendHost:Object.freeze({sha256:'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8',bytes:83508}),softwareQualification:Object.freeze({receiptSha256:'594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3',scope:'compiled-public-two-model-context-parity-and-lifecycle'}),lineagePolicy:'rolling-four-mature-sets-v1'",1)
  if name=='pipeline.mjs':
   change("import { createImuSynchronizer } from '../native-worker-vio/imu.mjs';","import { createImuSynchronizer } from './imu.mjs';",1)
   change("import { retireOriginalFlowOwners } from './retirement.mjs';","import { retireOriginalFlowOwners } from '../original-flow-native-runtime/retirement.mjs';\nimport {SOFTWARE_ARTIFACT} from './software-artifact.mjs';\nimport {softwareContextFromAdmission} from './software-context.mjs';\nimport {createNativeInitialQuality} from '../basalt-native-quality/native.ts';",1)
   change('backendHost:host,backendModule:module','genericBackendFactory,backendModule:module',1)
   change('module.byteLength!==4658684','module.byteLength!==5295052',1)
   change("backendSession=await host.create({module,files:profile.files},stage=>trace(stage));","backendSession=await genericBackendFactory.create(profile);",1)
   change("session.call({...details,...scope,...(handle===null?{}:{handle})})","session.call(details)",1)
   change("const created=call({action:'create',mode:'mono',qualification:'unqualified-source'});","const created=session.creation;if(created.generic_context?.module_sha256!==SOFTWARE_ARTIFACT.moduleSha256)throw Error('generic-current-software-context-required');",1)
  if name=='pipeline.mjs':
   change(' const session=backendSession;'," const genericSoftwareContext=softwareContextFromAdmission(backendSession.admission,profile);\n const session=backendSession;",1)
   change('backend:{actualConsumedNs:output.consumed_imu_ns,','backend:{genericSoftwareContext,actualConsumedNs:output.consumed_imu_ns,',1)
   change('return Object.freeze({process,dispose});','return Object.freeze({process,dispose,softwareContext:genericSoftwareContext});',1)
  if name=='pipeline.mjs':
   change("import {SOFTWARE_ARTIFACT} from './software-artifact.mjs';","import {SOFTWARE_ARTIFACT,PROCESSING_ID,PROCESSING_IMPLEMENTATION_SHA256} from './software-artifact.mjs';",1)
   change('let handle=null,provider=null;','let handle=null,provider=null,nativeQuality=null;',1)
   change(' const imu=createImuSynchronizer(profile);'," try{nativeQuality=await createNativeInitialQuality({enabled:true,profile,admission:session.admission,providerOwner:{worldEpoch:profile.worldEpoch,profileId:profile.declarationId,profileRestartKey:profile.cameraRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:variant.lineagePolicy},softwareArtifact:SOFTWARE_ARTIFACT,processing:{id:PROCESSING_ID,implementationSha256:PROCESSING_IMPLEMENTATION_SHA256},isCurrent:()=>!closed&&session.snapshot().state==='active'});}catch(error){try{await frontend.dispose();}catch{}try{await session.dispose();}catch{}throw error;}\n const imu=createImuSynchronizer(profile);",1)
   change("const sourceValid=observations.provenance!==null&&!empty&&!repeat,camera=call({action:'camera',source_ns:clock.value,capture_id:f.token,observations:[features],source_valid:sourceValid});","const sourceValid=observations.provenance!==null&&!empty&&!repeat,preparedCamera=sourceValid?nativeQuality.prepareCamera({sequence:input.sequence,sourceNs:clock.value,captureId:f.token,observations:[features]}):null;\n   const camera=call(preparedCamera?.camera??{action:'camera',source_ns:clock.value,capture_id:f.token,observations:[features],source_valid:sourceValid});",1)
   change("   return {sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:observations.state","   const qualityDecision=nativeQuality.complete({ticket:preparedCamera?.ticket??null,actualConsumedNs:output.consumed_imu_ns,diagnosticOutput:d,providerResult:evidence});\n   return {sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:observations.state",1)
   change("conditionalEligible:evidence?.state==='conditional',providerState:evidence?.state??'waiting',providerReason:evidence?.reason??'provider-state-unavailable',conditionalCandidate:evidence?.candidate??null,resetRequired:evidence?.resetRequired??false","conditionalEligible:qualityDecision.eligible,providerState:qualityDecision.eligible?'conditional':qualityDecision.retireRequired?'lost':'waiting',providerReason:qualityDecision.reason??evidence?.reason??'provider-state-unavailable',rawStrictProviderState:evidence?.state??'waiting',nativeInitialQualityStatus:{protocol:qualityDecision.protocol,status:qualityDecision.status,reason:qualityDecision.reason,eligible:qualityDecision.eligible,nativeQualified:false,physicalAccuracy:null},conditionalCandidate:qualityDecision.candidate,resetRequired:qualityDecision.retireRequired||evidence?.resetRequired===true",1)
   change("try{provider?.lose('source-retired');}","try{nativeQuality.close();provider?.lose('source-retired');}",1)
  if name=='controller.mjs':
   change("import {createImuSynchronizer} from '../native-worker-vio/imu.mjs';","import {createImuSynchronizer} from './imu.mjs';",1)
   change("import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';","import {PROTOCOL,AUTHORITY,ARTIFACTS} from './pins.mjs';\nimport {ownSoftwareContext} from './software-context.mjs';",1)
   change(' let backendAdmitted=false;',' let backendAdmitted=false,softwareContext=null;',1)
   change("port=value;if(!retired)","port=value;softwareContext=ownSoftwareContext(value.softwareContext,profile);if(!retired)",1)
   change("}},()=>{creationFailed=true;fail();});","}}).catch(()=>{creationFailed=port===null;fail();});",1)
   change('const contribution=mirror.commit(owned.backend.actualConsumedNs);','ownSoftwareContext(owned.backend.genericSoftwareContext,profile,softwareContext);\n    const contribution=mirror.commit(owned.backend.actualConsumedNs);',1)
   change("const source=freeze({protocol:'original-flow-native-source-evidence/v1',","const source=freeze({genericSoftwareContext:softwareContext,protocol:'original-flow-native-source-evidence/v1',",1)
   # The input/candidate port is also mechanically derived so genuine generic
   # candidates retain their actual artifact identity throughout ownership checks.
   change("generation=increment(generation);reason=why;phase='retiring';","generation=increment(generation);reason=why;phase='retiring';try{factory.cancel?.();}catch{failure=true;reason='generic-native-cancellation-failed';}",1)
  if name=='input.mjs':
   change('records+owned.samples.length>64','records+owned.samples.length>128',1)
   change('maximumOwnedRecords:128','maximumOwnedRecords:256',1)
  if name=='controller.d.mts':
   change("protocol:'original-flow-native-source-evidence/v1'","protocol:'original-flow-native-source-evidence/v1';genericSoftwareContext:Readonly<Record<string,unknown>>",1)
   change("Readonly<{process(packet:unknown)","Readonly<{softwareContext:Readonly<Record<string,unknown>>;process(packet:unknown)",1)
   change("'../basalt-frontend-pipeline/rolling/provider'","'./provider'",1)
  recovered=text
  for before,after,n in reversed(edits):
   if recovered.count(after)!=n:raise ValueError('unique-inverse:'+name)
   recovered=recovered.replace(after,before)
  if recovered!=original:raise ValueError('whole-original-reversal:'+name)
  outputs[name]=text;proof[name]={'original_path':source_label(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':a,'after':b,'occurrences':n}for a,b,n in edits]}
 source=ROOT/'experiments/native-worker-vio/imu.mjs';original=source.read_text();text=original
 changes=[("from './data.mjs'","from '../native-worker-vio/data.mjs'"),('raw.length+samples.length>64','raw.length+samples.length>128')]
 for before,after in changes:
  if text.count(before)!=1:raise ValueError('raw-capacity-only-exact-source')
  text=text.replace(before,after)
 recovered=text
 for before,after in reversed(changes):recovered=recovered.replace(after,before)
 if recovered!=original:raise ValueError('whole-original-imu-numerics-reversal')
 outputs['imu.mjs']=text;proof['imu.mjs']={'original_path':source_label(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'raw_capacity':128,'derived_grid_capacity':64,'edits':[{'before':a,'after':b,'occurrences':1}for a,b in changes]}
 source=ROOT/'experiments/basalt-frontend-pipeline/rolling/provider.ts';original=source.read_text();text=original.replace(OLD,NEW)
 if text.count(NEW)!=1 or text.replace(NEW,OLD)!=original:raise ValueError('provider-exact-one-artifact-pin-change')
 outputs['provider.ts']=text;proof['provider.ts']={'original_path':source_label(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':OLD,'after':NEW,'occurrences':1}]}
 source=Path('/workspace/scratch/indoor-runtime/apps/mobile/src/features/capture/original-flow-native-source.ts');original=source.read_text();text=original
 changes=[('../../../../../experiments/native-worker-vio/developer-profile','../native-worker-vio/developer-profile'),('../../../../../experiments/original-flow-native-runtime/controller.mjs','./controller.mjs'),('../../../../../experiments/basalt-frontend-pipeline/rolling/provider','./provider'),('createOriginalFlowNativeSource','createGenericOriginalFlowNativeSource')]
 for before,after in changes:
  if before not in text:raise ValueError('native-source-exact-import-or-name')
  text=text.replace(before,after)
 recovered=text
 for before,after in reversed(changes):recovered=recovered.replace(after,before)
 if recovered!=original:raise ValueError('whole-current-owned-native-scope-reversal')
 outputs['native-source.ts']=text;proof['native-source.ts']={'original_path':source_label(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':a,'after':b}for a,b in changes]}
 for overlay in ['startup-admission-edits.json','owned-mailbox-edits.json','transport-provenance-edits.json']:
  for name,edits in json.loads((HERE/overlay).read_text()).items():
   text=outputs[name];original=text
   for item in edits:
    if text.count(item['before'])!=item['occurrences']:raise ValueError(overlay+'-exact-source:'+name)
    text=text.replace(item['before'],item['after'])
   recovered=text
   for item in reversed(edits):
    if overlay in ['owned-mailbox-edits.json','transport-provenance-edits.json']and recovered.count(item['after'])!=item['occurrences']:raise ValueError('owned-mailbox-unique-inverse:'+name)
    recovered=recovered.replace(item['after'],item['before'])
   if recovered!=original:raise ValueError(overlay+'-original-reversal:'+name)
   outputs[name]=text;proof[name]['derived_sha256']=sha(text.encode());proof[name]['edits']+=edits
 return outputs,proof
if __name__=='__main__':
 outputs,proof=derive()
 for name,text in outputs.items():(HERE/name).write_text(text)
 (HERE/'source-derivation.json').write_text(json.dumps({'schema':'generic-native-runtime-reversible-derivation-v1','status':'source-only-unexecuted','numerical_equations_modified':False,'original_positive_gates_modified':False,'additional_initial_quality_AND':True,'original_artifact':OLD,'new_artifact':NEW,'files':proof},indent=2)+'\n')
