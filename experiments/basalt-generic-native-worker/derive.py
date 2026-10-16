"""MIT. Mechanical source variant; original numeric/policy bodies reverse byte-exactly."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OLD='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'
NEW='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'
def sha(b):return hashlib.sha256(b).hexdigest()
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
  if name=='pins.mjs':change('bytes:4658684','bytes:5295052',1)
  if name=='pipeline.mjs':
   change("import { retireOriginalFlowOwners } from './retirement.mjs';","import { retireOriginalFlowOwners } from '../original-flow-native-runtime/retirement.mjs';\nimport {SOFTWARE_ARTIFACT} from './software-artifact.mjs';",1)
   change('backendHost:host,backendModule:module','genericBackendFactory,backendModule:module',1)
   change('module.byteLength!==4658684','module.byteLength!==5295052',1)
   change("backendSession=await host.create({module,files:profile.files},stage=>trace(stage));","backendSession=await genericBackendFactory.create(profile);",1)
   change("session.call({...details,...scope,...(handle===null?{}:{handle})})","session.call(details)",1)
   change("const created=call({action:'create',mode:'mono',qualification:'unqualified-source'});","const created=session.creation;if(created.generic_context?.module_sha256!==SOFTWARE_ARTIFACT.moduleSha256)throw Error('generic-current-software-context-required');",1)
  if name=='controller.mjs':
   # The input/candidate port is also mechanically derived so genuine generic
   # candidates retain their actual artifact identity throughout ownership checks.
   change("generation=increment(generation);reason=why;phase='retiring';","generation=increment(generation);reason=why;phase='retiring';try{factory.cancel?.();}catch{failure=true;reason='generic-native-cancellation-failed';}",1)
  if name=='controller.d.mts':change("'../basalt-frontend-pipeline/rolling/provider'","'./provider'",1)
  recovered=text
  for before,after,n in reversed(edits):
   if recovered.count(after)!=n:raise ValueError('unique-inverse:'+name)
   recovered=recovered.replace(after,before)
  if recovered!=original:raise ValueError('whole-original-reversal:'+name)
  outputs[name]=text;proof[name]={'original_path':str(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':a,'after':b,'occurrences':n}for a,b,n in edits]}
 source=ROOT/'experiments/basalt-frontend-pipeline/rolling/provider.ts';original=source.read_text();text=original.replace(OLD,NEW)
 if text.count(NEW)!=1 or text.replace(NEW,OLD)!=original:raise ValueError('provider-exact-one-artifact-pin-change')
 outputs['provider.ts']=text;proof['provider.ts']={'original_path':str(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':OLD,'after':NEW,'occurrences':1}]}
 source=Path('/workspace/scratch/indoor-runtime/apps/mobile/src/features/capture/original-flow-native-source.ts');original=source.read_text();text=original
 changes=[('../../../../../experiments/native-worker-vio/developer-profile','../native-worker-vio/developer-profile'),('../../../../../experiments/original-flow-native-runtime/controller.mjs','./controller.mjs'),('../../../../../experiments/basalt-frontend-pipeline/rolling/provider','./provider'),('createOriginalFlowNativeSource','createGenericOriginalFlowNativeSource')]
 for before,after in changes:
  if before not in text:raise ValueError('native-source-exact-import-or-name')
  text=text.replace(before,after)
 recovered=text
 for before,after in reversed(changes):recovered=recovered.replace(after,before)
 if recovered!=original:raise ValueError('whole-current-owned-native-scope-reversal')
 outputs['native-source.ts']=text;proof['native-source.ts']={'original_path':str(source),'original_sha256':sha(original.encode()),'derived_sha256':sha(text.encode()),'whole_original_reversal':True,'edits':[{'before':a,'after':b}for a,b in changes]}
 return outputs,proof
if __name__=='__main__':
 outputs,proof=derive()
 for name,text in outputs.items():(HERE/name).write_text(text)
 (HERE/'source-derivation.json').write_text(json.dumps({'schema':'generic-native-runtime-reversible-derivation-v1','status':'source-only-unexecuted','numerical_equations_modified':False,'positive_gates_modified':False,'original_artifact':OLD,'new_artifact':NEW,'files':proof},indent=2)+'\n')
