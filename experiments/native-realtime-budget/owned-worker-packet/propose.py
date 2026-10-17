# SPDX-License-Identifier: MIT
# Source-only small-file proposal. Does not run compiler/Node/bundler/module/tests,
# write production pins, copy old assets, or read large binary/tool bodies.
from pathlib import Path
import argparse,hashlib,json,uuid
p=argparse.ArgumentParser();p.add_argument('--source-root',default='/workspace/scratch/indoor-runtime');p.add_argument('--minor-reservation-mib',type=int,default=2560);a=p.parse_args()
root=Path(a.source_root).resolve();here=Path(__file__).resolve().parent;base=Path('/tmp/walkthu-native-realtime-budget-external');sha=lambda b:hashlib.sha256(b).hexdigest()
priorPath=root/'experiments/basalt-generic-native-worker/processing-source.json';prior=priorPath.read_bytes();priorSha=sha(prior);assert priorSha=='9d793e349e2d38d95d3e84a2857e54d97e4d119db99650a9a2872c6cf6d2d59e'
manifest=json.loads(prior);assert len(manifest['sources'])==17
additions=['experiments/basalt-generic-native-worker/native-worker-host/'+name for name in ['runtime.mjs','owned-worker-packet.mjs','contract.mjs']]
assert not set(additions)&{row['path']for row in manifest['sources']}
rows=[];priorDrift=[]
for row in manifest['sources']+[{'path':path}for path in additions]:
 path=root/row['path'];body=path.read_bytes();assert len(body)<=256*1024
 current={'path':row['path'],'bytes':len(body),'sha256':sha(body)}
 if 'sha256'in row and (row['sha256']!=current['sha256']or row['bytes']!=current['bytes']):priorDrift.append({'before':row,'after':current})
 rows.append(current)
manifest['sources']=rows;body=(json.dumps(manifest,sort_keys=True,separators=(',',':'))+'\n').encode();digest=sha(body);(here/'proposed-processing-source.json').write_bytes(body)
worker=root/'experiments/basalt-generic-native-worker/native-worker-host';builder=worker/'mobile-materialize.cjs';entry=worker/'entry.mjs';runtime=worker/'runtime.mjs';validator=worker/'owned-worker-packet.mjs';contract=worker/'contract.mjs'
assert "build('entry.mjs')"in builder.read_text()and 'bundle:true'in builder.read_text()and "put('native-worker.js'"in builder.read_text()
assert "from './runtime.mjs'"in entry.read_text()or "from'./runtime.mjs'"in entry.read_text()
assert "from'./owned-worker-packet.mjs'"in runtime.read_text()and 'session.process(ownReceivedWorkerPacket(data.packet))'in runtime.read_text()
proof=json.loads((worker/'owned-worker-packet-source.json').read_text());assert sha(runtime.read_bytes())==proof['newRuntimeSha256']and sha(validator.read_bytes())==proof['newValidatorSha256']and sha(contract.read_bytes())==proof['oldDefaultContractSha256']
software=root/'experiments/basalt-generic-native-worker/software-artifact.mjs';oldSoftware=software.read_text();assert oldSoftware.count("PROCESSING_IMPLEMENTATION_SHA256='"+priorSha+"'")==1;newSoftware=oldSoftware.replace("PROCESSING_IMPLEMENTATION_SHA256='"+priorSha+"'","PROCESSING_IMPLEMENTATION_SHA256='"+digest+"'").encode()
(here/'proposed-software-artifact.mjs.txt').write_bytes(newSoftware)
proposal={'schema':'owned-worker-packet20-source-proposal/v1','status':'prepared-source-only-unapplied','priorProcessingSha256':priorSha,'proposedProcessingSha256':digest,'sourceCount':20,'sourceBytes':sum(row['bytes']for row in rows),'prior17SourceDrift':priorDrift,'newSourcePaths':additions,
 'producerUnchanged':{'path':'experiments/native-realtime-budget/retained-imu32/producer.mjs','sha256':sha((root/'experiments/native-realtime-budget/retained-imu32/producer.mjs').read_bytes())},
 'bundleReachability':{'status':'static-source-verified-not-emitted-bundle-proof','edges':['mobile-materialize.cjs build(entry.mjs),bundle:true → native-worker.js','entry.mjs imports installNativeFlowWorker from runtime.mjs','runtime.mjs imports and calls ownReceivedWorkerPacket on process data.packet'],'inputs':[{'path':str(path),'bytes':path.stat().st_size,'sha256':sha(path.read_bytes())}for path in [builder,entry,runtime,validator,contract]],'actualEmittedHelperCheckRequired':'verify-materialized.py requires actual materializer helper/runtime/default source pins and emitted helper/call marker'},
 'licenseAndMeaning':'New validator is original MIT code. Existing LICENSES/THIRD-PARTY-NOTICES inputs and physical/acquisition/metric unknown semantics unchanged. No new dependency or native/WASM code.',
 'rootOwnedChanges':['processing-source.json exact proposed bytes','software-artifact.mjs exact projected constant','web decoder exact new processing pin + historical9d rejection','native Gradle manifest AFTER actual new9body assets exist'],
 'currentQualification':'15 authored source/consumer controls passed separately; no new asset/browser/kernel/throughput/native admission yet',
 'sourceFacts':'Only runtime owned process ingress allocation changes; create/result/default/bridge copies and all caps/ownership/unknown states remain',
 'blockers':['Any prior17SourceDrift requires explicit scope review; do not silently claim receive-only performance causality','Root must independently apply projected processing/software before materialization guards can pass','No timing run follows source changes automatically; fresh lease required']}
(here/'processing-proposal.json').write_text(json.dumps(proposal,indent=2)+'\n')
# Reuse exact already-verified artifact/tool closure metadata; actual execution
# must rehash every pin. Refresh ONLY small owned source bodies here.
oldPlan=base/'retained-imu32-materialize-plan-75fdb5d0-1d92-42e2-8b42-b70afee18f95.json';old=json.loads(oldPlan.read_text());oldReceipt=base/'retained-imu32-materialize-75fdb5d0-1d92-42e2-8b42-b70afee18f95/receipt.json';verified=json.loads(oldReceipt.read_text());assert verified['status']=='passed'and verified['exit_code']==0 and verified['source_unchanged']and not verified['remaining_owned']and not verified['remaining_groups'];assert verified['plan_sha256']==sha(oldPlan.read_bytes())
pins={row['path']:row.copy()for row in old['inputs']};refreshed=[];cached=[]
for key,row in pins.items():
 path=Path(key)
 if key.startswith(str(root)+'/')and '/node_modules/'not in key and path.is_file()and path.stat().st_size<=256*1024:
  content=path.read_bytes();row.update(bytes=len(content),sha256=sha(content));refreshed.append(key)
 else:cached.append(key)
for row in rows:pins[str(root/row['path'])]={'path':str(root/row['path']),'bytes':row['bytes'],'sha256':row['sha256']}
pins[str(priorPath)]={'path':str(priorPath),'bytes':len(body),'sha256':digest};pins[str(software)]={'path':str(software),'bytes':len(newSoftware),'sha256':sha(newSoftware)}
for path in [oldPlan,oldReceipt,Path(__file__).resolve(),here/'processing-proposal.json',here/'proposed-processing-source.json',here/'proposed-software-artifact.mjs.txt']:
 content=path.read_bytes();pins[str(path)]={'path':str(path),'bytes':len(content),'sha256':sha(content)}
ident=str(uuid.uuid4());out=base/('owned-worker-packet-materialize-'+ident);file=base/('owned-worker-packet-materialize-plan-'+ident+'.json')
plan={**old,'schema':'owned-worker-packet20-assets-materialize/v1','status':'prepared-unexecuted-requires-root-projected-processing','cwd':str(root),'processingSha256':digest,'priorPlanSha256':sha(oldPlan.read_bytes()),'priorSuccessfulReceiptSha256':sha(oldReceipt.read_bytes()),'sourceCount':20,'projectedProductionInputs':[str(priorPath),str(software)],'cachedBinaryAndToolPinsRequireFreshRuntimeGuard':cached,
 'command':[old['command'][0],'--max-old-space-size=512',str(builder),str(out/'assets')],'additional_reservation_bytes':(512+a.minor_reservation_mib)*1024**2,'reservation_components':{'own512MiB':512*1024**2,'rootDeclaredMinorBytes':a.minor_reservation_mib*1024**2},'declared_affinity':[3],'inputs':sorted(pins.values(),key=lambda row:row['path']),'scope':'Fresh9body asset source packaging only; no compiler/module/native/browser/GT/phone or performance execution'}
assert plan['whole_s']==60 and plan['execution_s']==50 and plan['output_cap_bytes']==32*1024**2 and plan['file_cap_bytes']==16*1024**2
file.write_text(json.dumps(plan,indent=2)+'\n');planSha=sha(file.read_bytes());python='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python';loc={'plan':str(file),'sha256':planSha,'output':str(out),'status':plan['status'],'processingSha256':digest,'pins':len(plan['inputs']),'freshSmallSourcePins':len(refreshed),'cachedGuardedBinaryToolPins':len(cached),'command':['timeout','--kill-after=5s','65s','taskset','-c','3',python,'-B',str(root/'experiments/native-realtime-budget/supervise.py'),'--plan',str(file),'--sha256',planSha,'--output',str(out)]}
(here/'materialize-proposal.json').write_text(json.dumps(loc,indent=2)+'\n');(base/'next-owned-worker-packet-materialize.json').write_text(json.dumps(loc,indent=2)+'\n')
print(json.dumps({'status':proposal['status'],'sourceCount':20,'sourceBytes':proposal['sourceBytes'],'prior17DriftCount':len(priorDrift),'processingSha256':digest,'materializePlanSha256':planSha,'materializePointer':str(base/'next-owned-worker-packet-materialize.json'),'moduleOrAssetExecution':False}))
