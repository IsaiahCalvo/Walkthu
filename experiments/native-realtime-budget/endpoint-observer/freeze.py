# SPDX-License-Identifier: MIT
# Prospective source-only resource variant of sealed single-core failure; no runtime.
import pathlib,json,hashlib,uuid
root=pathlib.Path(__file__).resolve().parents[3]
base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
prior=base/'startup-realtime-plan-0cad9522-e031-456f-96ab-63af8c051379.json'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(prior)=='0346d3e5df5cb7d2df5dc9f4e74a0da02c17a439a3118f2d9f1b1746e502c03d'
plan=json.loads(prior.read_text())
for x in plan['inputs']:
 p=pathlib.Path(x['path']);assert p.stat().st_size==x['bytes']and sha(p)==x['sha256'],str(p)
oldInputs=list(plan['inputs']);ident=str(uuid.uuid4());out=base/('endpoint-realtime-'+ident);file=base/('endpoint-realtime-plan-'+ident+'.json')
assert pathlib.Path('/sys/fs/cgroup/cpuset.cpus.effective').read_text().strip()=='0-4'
assert pathlib.Path('/sys/fs/cgroup/cpu.max').read_text().strip()=='800000 200000'
plan['command']=[str(file)if x==str(prior)else str(out/'actual')if x==plan['command'][-1]else x for x in plan['command']]
plan.update(declared_affinity=[3,4],allowed_task_affinity=[0,1,2,3,4],cgroup_cpu_max='800000 200000',minor_reservation_bytes=512*1024**2,resource_variant='outer3-4-managed-cpuset0-4/quota4-endpoint-observation-v3',prior_plan_sha256=sha(prior),affinity_sampling='initial-direct-runner-final-endpoints/fatal-append-before-abort;running-only-cgroup-and-supervisor;childmasks-UNOBSERVED',unobserved_affinity='unknown')
for p in sorted(pathlib.Path(__file__).parent.glob('*')):
 if p.is_file()and p.suffix in ['.py','.json','.md']:plan['inputs'].append({'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)})
upstream=pathlib.Path(__file__).parent.parent/'multicore'
for p in sorted(upstream.iterdir()):
 if p.is_file()and p.suffix in ['.py','.json','.md']:plan['inputs'].append({'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)})
tools=json.loads((upstream/'launcher-source.json').read_text())
known={x['path']for x in plan['inputs']}
for x in tools['inputs']:
 p=pathlib.Path(x['path']);assert p.stat().st_size==x['bytes']and sha(p)==x['sha256']
 if x['path']not in known:plan['inputs'].append({k:x[k]for k in ['path','bytes','sha256']});known.add(x['path'])
assert len({x['path']for x in plan['inputs']})==len(plan['inputs'])
assert plan['inputs'][:len(oldInputs)]==oldInputs
file.write_text(json.dumps(plan,indent=2)+'\n')
location={'plan':str(file),'sha256':sha(file),'output':str(out),'pins':len(plan['inputs']),'command':['timeout','--kill-after=5s','185s','taskset','-c','3,4','python3','-B',str(pathlib.Path(__file__).parent/'supervise.py'),'--plan',str(file),'--sha256',sha(file),'--output',str(out)]}
(base/'next-endpoint-realtime.json').write_text(json.dumps(location,indent=2)+'\n');print(json.dumps(location))
