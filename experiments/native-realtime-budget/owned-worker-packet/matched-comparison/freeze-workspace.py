# SPDX-License-Identifier: MIT
# Rebind only filesystem ownership/observation metadata; no execution or asset hashing.
from pathlib import Path
import hashlib,json,os,uuid
HERE=Path(__file__).resolve().parent;BASE=Path('/tmp/walkthu-native-realtime-budget-external');WORK=Path('/workspace/scratch/native-worker-assets-external')
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(p):
 p=Path(p).resolve();body=p.read_bytes();assert len(body)<=256*1024;return {'path':str(p),'bytes':len(body),'sha256':sha(body)}
prior=BASE/'owned-worker-matched-plan-b27dfe6d-2d6f-4648-92ac-7c91a3dd69cf.json';assert sha(prior.read_bytes())=='bf37af6ebb5a8ebd94a9f32cfde496f5644fc2e60701005030c198932a42ac00';old=json.loads(prior.read_text())
derivation=json.loads((HERE/'owned-supervisor-derivation.json').read_text());assert sha((HERE/'owned-supervise.py').read_bytes())==derivation['derivedSha256']and sha(Path(derivation['original']).read_bytes())==derivation['originalSha256']and derivation['inverseByteEqual']
reverse=(HERE/'owned-supervise.py').read_text()
for edit in reversed(derivation['edits']):assert reverse.count(edit['after'])==1;reverse=reverse.replace(edit['after'],edit['before'])
assert reverse==Path(derivation['original']).read_text()
node=old['command'][0];node_pin=next(r for r in old['inputs']if r['path']==node)
assert node=='/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'and node_pin['sha256']=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'
inputs={r['path']:dict(r)for r in old['inputs']}
new_sources=['owned-supervise.py','pool_guard.py','test_pool_guard.py','derive-owned-supervisor.py','owned-supervisor-derivation.json','freeze-workspace.py','filesystem-variant.md']
for name in new_sources:row=pin(HERE/name);inputs[row['path']]=row
inputs[str(prior)]=pin(prior)if prior.stat().st_size<=256*1024 else {'path':str(prior),'bytes':prior.stat().st_size,'sha256':'bf37af6ebb5a8ebd94a9f32cfde496f5644fc2e60701005030c198932a42ac00'}
ident=str(uuid.uuid4());out=WORK/('owned-worker-matched-'+ident);file=WORK/('owned-worker-matched-workspace-plan-'+ident+'.json');assert not out.exists()
plan={**old,'schema':'owned-worker-exact-matched-workspace-plan/v1','status':'prepared-unexecuted-await-root-lease','command':[*old['command'][:-1],str(out/'actual')],'inputs':sorted(inputs.values(),key=lambda r:r['path']),'output_directory':str(out),'owned_temp_directory':str(out/'owned-temp'),'owned_temp_cap_bytes':128*1024**2,'owned_temp_forecast_bytes':128*1024**2,'artifact_output_forecast_bytes':64*1024**2,'output_filesystem_reserve_bytes':512*1024**2,'independent_tmp_reserve_bytes':512*1024**2,'preflight_output_free_required_bytes':704*1024**2,'actualRuntimeNode':{'path':node,'sha256':node_pin['sha256'],'version':'v22.23.3','basis':'actual matched command and immutable cached Node22 pin; inherited Node24 metadata corrected without changing executable'},'priorPreparedUnexecutedPlanSha256':'bf37af6ebb5a8ebd94a9f32cfde496f5644fc2e60701005030c198932a42ac00','resourceVariant':'filesystem-only: fresh workspace output +own128MiB temp +independent tmp512; runtime/source packets/packages/maths unchanged','source_input_bytes':sum(r['bytes']for r in inputs.values())}
assert plan['command'][:-1]==old['command'][:-1]and plan['packages']==old['packages']and plan['seal']==old['seal']and plan['journalJoin']==old['journalJoin']
assert plan['whole_s']==180 and plan['execution_s']==170 and plan['output_cap_bytes']==64*1024**2 and plan['file_cap_bytes']==16*1024**2
assert plan['additional_reservation_bytes']==275*1024**3//100 and plan['minor_reservation_bytes']==512*1024**2 and plan['scheduledContexts']==12 and plan['scheduledProcessCalls']==16 and plan['order']==['oldcopy','receiveowned','receiveowned','oldcopy']
file.write_text(json.dumps(plan,indent=2)+'\n');python='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python';supervisor=HERE/'owned-supervise.py'
pointer={'plan':str(file),'sha256':sha(file.read_bytes()),'output':str(out),'status':plan['status'],'pins':len(plan['inputs']),'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4',python,'-B',str(supervisor),'--plan',str(file),'--sha256',sha(file.read_bytes()),'--output',str(out)]}
(HERE/'workspace-runtime-pointer.json').write_text(json.dumps(pointer,indent=2)+'\n');(BASE/'next-owned-worker-matched-workspace.json').write_text(json.dumps(pointer,indent=2)+'\n');(HERE/'workspace-runtime-plan.json').write_bytes(file.read_bytes())
# Two new filesystem fault controls only: old20 pass stays historical unchanged.
control_ident=str(uuid.uuid4());control_out=WORK/('owned-worker-matched-'+control_ident);control_file=WORK/('owned-worker-pool-controls-plan-'+control_ident+'.json')
required=[Path(p)for p in [derivation['original'],'/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/process_limits.py','/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/endpoint-observer/affinity.py','/workspace/scratch/indoor-runtime/experiments/native-realtime-budget/multicore/affinity.py','/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/run_trace.py','/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity/resource_watch.py',python]]+[HERE/name for name in new_sources]
control_inputs=[pin(p)for p in required if p.stat().st_size<=256*1024]
for p in required:
 if p.stat().st_size>256*1024:
  control_inputs.append(next(dict(r)for r in old['inputs']if r['path']==str(p)))
control={**plan,'schema':'owned-worker-two-pool-fault-controls/v1','cwd':str(HERE),'command':[python,'-B','-m','unittest','-v','test_pool_guard.py'],'inputs':control_inputs,'whole_s':30,'execution_s':20,'additional_reservation_bytes':512*1024**2,'minor_reservation_bytes':2560*1024**2,'scheduledContexts':0,'scheduledProcessCalls':0,'expectedPureControls':2,'output_directory':str(control_out),'owned_temp_directory':str(control_out/'owned-temp'),'scope':'Two new pure filesystem fault controls only; no old20 repeat or browser/kernel'}
for key in ['packages','seal','journalJoin','actualRuntimeNode','order','cases']:control.pop(key,None)
control['actualControlInterpreter']=python
control_file.write_text(json.dumps(control,indent=2)+'\n');control_pointer={'plan':str(control_file),'sha256':sha(control_file.read_bytes()),'output':str(control_out),'status':'prepared-unexecuted-await-root-lease','pins':len(control_inputs),'command':['timeout','--kill-after=5s','35s','taskset','-c','3,4',python,'-B',str(supervisor),'--plan',str(control_file),'--sha256',sha(control_file.read_bytes()),'--output',str(control_out)]}
(HERE/'pool-controls-pointer.json').write_text(json.dumps(control_pointer,indent=2)+'\n');(HERE/'pool-controls-plan.json').write_bytes(control_file.read_bytes());(BASE/'next-owned-worker-pool-controls.json').write_text(json.dumps(control_pointer,indent=2)+'\n')
s=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());metric=sum(int(s[k])for k in ['anon','shmem','kernel']);free=lambda p:os.statvfs(p).f_bavail*os.statvfs(p).f_frsize
snapshot={'schema':'owned-worker-workspace-prelease-resource-snapshot/v1','executionAdmitted':False,'otherQueuedJobsMustBeTerminalBeforeBrowser':True,'conservativeBytes':metric,'ownBytes':plan['additional_reservation_bytes'],'minorBytes':plan['minor_reservation_bytes'],'forecastBytes':metric+plan['additional_reservation_bytes']+plan['minor_reservation_bytes'],'memoryLimitBytes':15*1024**3,'memoryForecastFitsAtSnapshot':metric+plan['additional_reservation_bytes']+plan['minor_reservation_bytes']<=15*1024**3,'tmpFreeBytes':free('/tmp'),'tmpReserveBytes':512*1024**2,'workspaceFreeBytes':free(out.parent),'workspaceReservePlusFullCapForecastBytes':704*1024**2,'artifactCapBytes':64*1024**2,'ownedTempCapBytes':128*1024**2,'oom':dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines()if line.startswith('oom')),'largeBinaryOrAssetBodiesRead':False,'runtimeExecuted':False}
(HERE/'workspace-resource-snapshot.json').write_text(json.dumps(snapshot,indent=2)+'\n');print(json.dumps({'status':'source-only-plans-unrun','runtimePlanSha256':pointer['sha256'],'runtimePins':pointer['pins'],'poolControlsSha256':control_pointer['sha256'],'poolControlPins':control_pointer['pins'],'snapshot':snapshot}))
