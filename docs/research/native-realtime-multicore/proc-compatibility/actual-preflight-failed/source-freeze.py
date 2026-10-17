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
oldInputs=list(plan['inputs']);ident=str(uuid.uuid4());out=base/('multicore-realtime-'+ident);file=base/('multicore-realtime-plan-'+ident+'.json')
plan['command']=[str(file)if x==str(prior)else str(out/'actual')if x==plan['command'][-1]else x for x in plan['command']]
plan.update(declared_affinity=[1,3,4],minor_reservation_bytes=512*1024**2,resource_variant='single-core3-to-multicore1-3-4/v1',prior_plan_sha256=sha(prior),affinity_sampling='all-observed-owned-live-process-tasks/preflight-running-before-after-cleanup/strict-equality',unobserved_affinity='unknown')
for p in sorted(pathlib.Path(__file__).parent.glob('*')):
 if p.is_file()and p.suffix in ['.py','.json','.md']:plan['inputs'].append({'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)})
assert len({x['path']for x in plan['inputs']})==len(plan['inputs'])
assert plan['inputs'][:len(oldInputs)]==oldInputs
file.write_text(json.dumps(plan,indent=2)+'\n')
location={'plan':str(file),'sha256':sha(file),'output':str(out),'pins':len(plan['inputs']),'command':['timeout','--kill-after=5s','185s','taskset','-c','1,3,4','python3','-B',str(pathlib.Path(__file__).parent/'supervise.py'),'--plan',str(file),'--sha256',sha(file),'--output',str(out)]}
(base/'next-multicore-realtime.json').write_text(json.dumps(location,indent=2)+'\n');print(json.dumps(location))
