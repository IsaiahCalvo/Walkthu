# SPDX-License-Identifier: MIT
# Freeze only. No materialization/module/native execution; root grants actual step.
import argparse,hashlib,json,pathlib,uuid
p=argparse.ArgumentParser();p.add_argument('--source-root',default='/workspace/scratch/indoor-runtime');p.add_argument('--processing-sha256',required=True);p.add_argument('--minor-reservation-mib',type=int,default=512);args=p.parse_args()
root=pathlib.Path(args.source_root).resolve();here=pathlib.Path(__file__).resolve().parent;base=pathlib.Path('/tmp/walkthu-native-realtime-budget-external')
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
prior=base/'observer-final-materialize-3942c221-3838-4cd1-bfc1-af9089c8a44b-plan.json'
old=json.loads(prior.read_text());paths={pathlib.Path(row['path']) for row in old['inputs']}
processing=root/'experiments/basalt-generic-native-worker/processing-source.json';assert sha(processing)==args.processing_sha256
manifest=json.loads(processing.read_text());assert len(manifest['sources'])==17
for row in manifest['sources']:
 path=root/row['path'];assert path.stat().st_size==row['bytes'] and sha(path)==row['sha256'];paths.add(path)
assert (root/'experiments/basalt-generic-native-worker/software-artifact.mjs').read_text().count("PROCESSING_IMPLEMENTATION_SHA256='"+args.processing_sha256+"'")==1
for folder in [root/'experiments/basalt-generic-native-worker',here]:
 paths.update(path for path in folder.rglob('*') if path.is_file() and '__pycache__'not in path.parts and path.suffix in {'.py','.json','.mjs','.mts','.cjs','.ts','.md','.patch'})
paths.update([prior,processing,pathlib.Path(__file__).resolve()])
node=pathlib.Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node');assert sha(node)=='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48';paths.add(node)
python=pathlib.Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python');paths.add(python)
ident=str(uuid.uuid4());out=base/('retained-imu32-materialize-'+ident);file=base/('retained-imu32-materialize-plan-'+ident+'.json')
plan={**old,'schema':'retained-imu32-assets-materialize/v1','status':'prepared-unexecuted-await-root-lease','cwd':str(root),'processingSha256':args.processing_sha256,'priorUnchangedArtifactPlan':str(prior),'priorPlanSha256':sha(prior),
 'command':[str(node),'--max-old-space-size=512',str(root/'experiments/basalt-generic-native-worker/native-worker-host/mobile-materialize.cjs'),str(out/'assets')],
 'additional_reservation_bytes':(512+args.minor_reservation_mib)*1024**2,'reservation_components':{'ownNodeAndPackagingBytes':512*1024**2,'minorDeclaredBytes':args.minor_reservation_mib*1024**2},'declared_affinity':[3],
 'inputs':[{'path':str(path),'bytes':path.stat().st_size,'sha256':sha(path)}for path in sorted(paths)],'scope':'fresh9body package only with actual17-source identity; no estimator/native execution or historical package mutation'}
assert plan['whole_s']==60 and plan['execution_s']==50 and plan['output_cap_bytes']==32*1024**2 and plan['file_cap_bytes']==16*1024**2
file.write_text(json.dumps(plan,indent=2)+'\n');digest=sha(file);supervisor=root/'experiments/native-realtime-budget/supervise.py'
loc={'plan':str(file),'sha256':digest,'output':str(out),'status':plan['status'],'pins':len(plan['inputs']),'inputBytes':sum(row['bytes']for row in plan['inputs']),
 'command':['timeout','--kill-after=5s','65s','taskset','-c','3',str(python),'-B',str(supervisor),'--plan',str(file),'--sha256',digest,'--output',str(out)]}
(base/'next-retained-imu32-materialize.json').write_text(json.dumps(loc,indent=2)+'\n');print(json.dumps(loc))
