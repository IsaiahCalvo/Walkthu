# SPDX-License-Identifier: MIT
# Prospective pure-control freeze; never imports/tests/compiles a module.
import argparse,hashlib,json,pathlib,re,uuid
p=argparse.ArgumentParser();p.add_argument('--source-root',required=True);p.add_argument('--minor-reservation-mib',type=int,default=512);a=p.parse_args()
root=pathlib.Path(a.source_root).resolve();here=root/'experiments/basalt-generic-native-worker/native-worker-host';base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
node=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python');helper=pathlib.Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health');sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(node)=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'
tests=[here/'owned-worker-packet.test.mjs',here/'runtime-context.test.mjs'];paths={node,python,root/'experiments/native-realtime-budget/supervise.py',root/'experiments/native-realtime-budget/process_limits.py',helper/'run_trace.py',helper/'continuity/resource_watch.py',here/'owned-worker-packet-source.json',here/'owned-worker-packet-source.patch',pathlib.Path(__file__).resolve()};todo=list(tests)
while todo:
 path=todo.pop().resolve()
 if path in paths:continue
 paths.add(path)
 text=path.read_text();specs=re.findall(r'''(?:from\s*|import\s*)['"]([^'"]+)['"]''',text)+re.findall(r'''(?:require|import)\(\s*['"]([^'"]+)['"]\s*\)''',text)
 for spec in specs:
  if spec.startswith('.'):
   target=(path.parent/spec).resolve();assert target.is_file(),str(target);todo.append(target)
ident=str(uuid.uuid4());out=base/('owned-worker-packet-controls-'+ident);file=base/('owned-worker-packet-controls-plan-'+ident+'.json')
plan={'schema':'owned-worker-packet-source-controls/v1','status':'prepared-unexecuted-await-root-lease','cwd':str(root),'command':[str(node),'--max-old-space-size=256','--test','--test-concurrency=1',*[str(t)for t in tests]],'expected_authored_tests':15,'whole_s':60,'execution_s':50,'file_cap_bytes':16*1024**2,'output_cap_bytes':32*1024**2,'declared_affinity':[3],'additional_reservation_bytes':(512+a.minor_reservation_mib)*1024**2,'reservation_components':{'ownBytes':512*1024**2,'minorDeclaredBytes':a.minor_reservation_mib*1024**2},'inputs':[{'path':str(path),'bytes':path.stat().st_size,'sha256':sha(path)}for path in sorted(paths)],'scope':'pure authored structuredClone/byteguard + actual frame/input/interpolation/Gray8 consumers + runtime fake-session controls; no numerical module, browser, Android or performance execution'}
file.write_text(json.dumps(plan,indent=2)+'\n');digest=sha(file);loc={'plan':str(file),'sha256':digest,'output':str(out),'status':plan['status'],'pins':len(paths),'inputBytes':sum(r['bytes']for r in plan['inputs']),'command':['timeout','--kill-after=5s','65s','taskset','-c','3',str(python),'-B',str(root/'experiments/native-realtime-budget/supervise.py'),'--plan',str(file),'--sha256',digest,'--output',str(out)]};(base/'next-owned-worker-packet-controls.json').write_text(json.dumps(loc,indent=2)+'\n');print(json.dumps(loc))
