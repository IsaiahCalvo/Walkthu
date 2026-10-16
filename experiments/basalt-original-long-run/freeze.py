"""MIT. Source-only plan construction: runtime identities inherited; no public rows or outputs read."""
from pathlib import Path
import hashlib,json,difflib
HERE=Path(__file__).resolve().parent
ROOT=HERE.parent.parent
BASE=ROOT/'experiments/basalt-frontend-pipeline'
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p,role):
 p=Path(p);return{'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p),'role':role}
def main():
 old=json.loads((BASE/'lifecycle/runtime-plan.json').read_text());native=Path(old['native_frontend_build_receipt']);build=json.loads(native.read_text())
 if sha(native)!=old['native_frontend_build_sha256']or build['status']!='completed-native-build':raise ValueError('actual-native-receipt')
 sources=[pin(p,'new-bounded-long-run-source')for p in sorted(HERE.iterdir())if p.is_file()and p.name!='plan.json']
 for relative in ['experiments/basalt-frontend-pipeline/lifecycle/runtime-plan.json','experiments/basalt-frontend-pipeline/lifecycle/results/build/artifact-pins.json','experiments/basalt-frontend-pipeline/lifecycle/results/build/receipt.json','experiments/basalt-frontend-pipeline/rolling/source-proof.json','experiments/basalt-frontend-pipeline/rolling/provider.patch','experiments/basalt-frontend-pipeline/abi-tape.mjs','experiments/basalt-frontend-pipeline/native-peer.mjs','experiments/public-worker-vio/retirement.mjs','experiments/visual-features/tracker.js','experiments/visual-features/feature-observations.js','experiments/visual-features/package.json','experiments/visual-features/vendor/jsfeat-selected.cjs','experiments/visual-features/vendor/JSFEAT-LICENSE','experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt','experiments/jsfeat-device-profiles/frontend.mjs','experiments/jsfeat-device-profiles/producer.py','experiments/native-worker-vio/public-observer-check/producer.py']:
  sources.append(pin(ROOT/relative,'exact-reused-method-or-license'))
 for p in [native,Path('/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.test.ts')]:sources.append(pin(p,'native-proof-or-authored-control-fixture'))
 provider=pin(BASE/'rolling/provider.ts','versioned-experimental-rolling-policy');sources.append(provider)
 if provider['sha256']!='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099':raise ValueError('exact-b175-policy')
 plan={'schema':'walkthu-basalt-original-long-run-v1','status':'frozen-before-output','execution_tree':str(HERE),'methods':['basalt','jsfeat'],'counts':{'nominal':601,'prefix':101,'empty':1,'frozen':2},'source_queries':1410,'all_cases':8,'whole_cap_s':900,'execution_cap_s':880,'controls_cap_s':120,'source_selection':'first601 chronological room1cam0, same existing checksummed public source, known development prefix not holdout','resolution':[320,240],'pixel_transform':'uint16 INTER_AREA float64 then floor/256 gray8; native gray8*256','no_gt':True,'native_qualified':False,'physical_accuracy':None,'positive_gates':[30,30,.05,8,3],'lineagePolicy':'rolling-four-mature-sets-v1','contract':old['contract'],'runtime':old['runtime'],'provider':provider,'lifecycleArtifact':old['lifecycleArtifact'],'native_frontend_plan_sha256':old['native_frontend_plan_sha256'],'native_frontend_build_receipt':str(native),'native_frontend_build_sha256':sha(native),'native_frontend':build['native_frontend'],'sources':sources,'native_runtime_sha256':build['actual_runtime_sha256'],'runtime_preparation_reads_existing_profile_only':True,'new_backend_build':False,'new_frontend_build':False,'new_assets':False,'full_archive_rehash':False}
 (HERE/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');digest=sha(HERE/'plan.json')
 command=['taskset','-c','<released-2-or-3>',old['runtime']['python']['path'],'-B',str(HERE/'run.py'),'--plan-sha256',digest,'--output','/tmp/walkthu-basalt-original-long-run-external/<freshUUID>','--build-receipt',str(native),'--build-sha256',sha(native)]
 print(json.dumps({'plan_sha256':digest,'command':command,'no_public_read_or_execution':True}))
if __name__=='__main__':main()
