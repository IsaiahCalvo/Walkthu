"""MIT. Seal actual successful build/current closure into fixed1202 replay; no row parsing."""
from pathlib import Path
import argparse,hashlib,json,math
HERE=Path(__file__).resolve().parent
EXTERNAL=Path('/tmp/walkthu-basalt-solver-health-external')
SEALED=Path('/tmp/walkthu-basalt-original-native-raster-480-external/run-2b837f74-72bd-4c91-b989-f3a844b4e9b7')
def sha(path):
 h=hashlib.sha256()
 with Path(path).open('rb')as f:
  for b in iter(lambda:f.read(65536),b''):h.update(b)
 return h.hexdigest()
def pin(path):
 p=Path(path).resolve();return{'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def need(condition,reason):
 if not condition:raise ValueError(reason)
def verify_build_closure(build,actual):
 """No orchestration/test/header/source exclusions: every old guarded input must match."""
 need(actual.get('status')=='completed-continuity-producer-build'and actual.get('passed')is True and actual.get('source_unchanged')is True and actual.get('baseline_byte_exact')is True and actual.get('remaining_owned')==[],'successful-actual-build-required')
 for key in ['elapsed_s','post_publication_checkpoint_s']:
  value=actual.get(key);need(type(value)in[int,float]and math.isfinite(value)and 0<=value<900,'actual-build-timing')
 expected=dict(build['known_sha256'])
 for record in build['sources']:
  p=Path(record['path']);need(p.is_absolute()and p.is_file()and not p.is_symlink()and p.stat().st_size==record['bytes'],'guarded-build-source-shape')
  need(str(p)not in expected or expected[str(p)]==record['sha256'],'build-manifest-conflict');expected[str(p)]=record['sha256']
 need(actual.get('source_before')==expected and actual.get('source_after')==expected,'actual-build-entire-guarded-closure')
 for path,digest in expected.items():need(sha(path)==digest,'post-build-source-model-cache-drift')
 for path,target in build['tool_realpaths'].items():need(str(Path(path).resolve())==target,'post-build-tool-alias-drift')
 for name in [*(j['name']for j in build['commands']),'sdk-verify']:
  need(actual.get('steps',{}).get(name,{}).get('status')=='passed','actual-build-step-incomplete')
 if build.get('reuse_estimator'):need(actual['steps'].get('estimator-reuse',{}).get('status')=='passed','actual-estimator-reuse-incomplete')
 for reused in build.get('reuse_bridges',[])+build.get('reuse_wrappers',[]):need(actual['steps'].get(reused['stage']+'-reuse',{}).get('status')=='passed','actual-other-reuse-incomplete')
 if build.get('reuse_wrappers'):need(actual.get('tracking240_relink_byte_exact')is True,'actual-completed240-relink')
 need(set(actual.get('artifacts',{}))=={'tracking240','exploratory480'},'fixed-built-module-denominator')
 for module in actual['artifacts'].values():need(pin(module['path'])==module,'actual-current-module-identity')
 return [pin(path)for path in sorted(expected)]
def make_plan(build_plan,build_plan_sha256,build_receipt,receipt_sha256):
 need(sha(build_plan)==build_plan_sha256,'caller-build-plan');need(sha(build_receipt)==receipt_sha256,'caller-build-receipt')
 actual=json.loads(Path(build_receipt).read_text());build=json.loads(Path(build_plan).read_text())
 need(actual.get('plan_sha256')==build_plan_sha256,'actual-build-plan-lineage')
 closure=verify_build_closure(build,actual)
 cases={}
 for label,folder in [('tracking240','tracking240-nominal'),('exploratory480','exploratory480-nominal')]:
  cases[label]={**build['profiles'][label],'module':actual['artifacts'][label],'tape':pin(SEALED/folder/'abi-tape.jsonl'),'raw':pin(SEALED/folder/'raw.jsonl')}
 sources=closure+[pin(p)for p in sorted(HERE.iterdir())if p.is_file()]
 sources.extend([pin(HERE.parent/'trace.mjs'),pin(HERE.parent/'run_trace.py'),pin(HERE.parent.parent/'basalt-frontend-pipeline/abi-tape.mjs'),pin(build_plan),pin(build_receipt)])
 proof=pin(Path(build['prepared'])/'source-proof.json')
 return {'schema':'basalt-trial-continuity-replay-plan-v1','status':'sealed-before-new-runtime','whole_cap_s':600,'execution_cap_s':540,'expected_emissions':1202,'expected_authored_control_emissions':6,'consumer_prefix_checks':{'count':202,'kind':'two-independent101-consumer-prefix-evaluations-of-sealed601-rows','extra_estimator_queries':0,'performed_by':'separate-certified-continuity-consumer-analysis'},'sourceModuleSha256':'659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701','producerSourceSha256':sha(HERE/'source-freeze.json'),'compiledReviewSha256':proof['sha256'],'prepared_source_proof':proof,'compiledReviewScope':'prepared-source-diff-only-not-independent-compiled-closure-review','build_plan':pin(build_plan),'build_receipt':pin(build_receipt),'build_source_closure_exclusions':[],'baselineModule':build['baseline_module'],'cases':cases,'node':build['node'],'host':build['host'],'sources':sources,'groundTruthRead':False,'numericalGateChanges':False,'per_case_s':225,'actual_controls_s':45,'node_heap_mib':512,'raw_row_bytes_cap':1048576,'raw_case_bytes_cap':192*1024**2,'ABI_tape_case_bytes_cap':32*1024**2,'external_total_bytes_cap':512*1024**2,'disk_reserve_bytes':512*1024**2,'source_before_after_guards':True,'no_compiler_or_frontend_regeneration':True,'expected_output_files':{'root':['receipt.json','actual-controls.json','actual-controls.txt','tracking240.txt','exploratory480.txt'],'per_profile':['raw.jsonl','actual-abi-tape.jsonl','actual-creation-admission.json','report.json']},'output_hashes':'actual-bytes-only-after-terminal-seal; unavailable-before-execution'}
def main():
 cli=argparse.ArgumentParser()
 for name in ['build-plan','build-receipt']:cli.add_argument('--'+name,required=True,type=Path)
 cli.add_argument('--build-plan-sha256',required=True);cli.add_argument('--receipt-sha256',required=True);cli.add_argument('--output',required=True,type=Path);cli.add_argument('--command-json',type=Path);cli.add_argument('--run-output',type=Path);a=cli.parse_args()
 need(a.output.is_absolute()and a.output.parent==EXTERNAL and not a.output.exists(),'fresh-external-replay-plan')
 need((a.command_json is None)==(a.run_output is None),'paired-command-output-options')
 for path in [a.command_json,a.run_output]:
  if path is not None:need(path.is_absolute()and path.parent==EXTERNAL and not path.exists(),'fresh-external-command-path')
 plan=make_plan(a.build_plan,a.build_plan_sha256,a.build_receipt,a.receipt_sha256)
 a.output.write_text(json.dumps(plan,indent=2)+'\n');digest=sha(a.output)
 if a.command_json is not None:
  command=['taskset','-c','3','/workspace/scratch/rgbd-odometry-venv/bin/python','-B',str(HERE/'run_replay.py'),'--plan',str(a.output),'--sha256',digest,'--output',str(a.run_output)]
  a.command_json.write_text(json.dumps({'schema':'basalt-continuity-postbuild-command-v1','status':'actual-build-sealed-runtime-not-started','cwd':str(HERE.parents[2]),'command':command,'replay_plan_sha256':digest,'successful_build_receipt_sha256':a.receipt_sha256,'runtime_execution_authorized_by_this_file':False,'native_compiler_commands':[],'expected_public_emissions':1202,'separate_authored_control_emissions':6,'separate_consumer_prefix_checks':202,'expected_output_files':plan['expected_output_files'],'raw_output_hashes':None,'raw_hash_state':'unknown-until-actual-terminal-seal'},indent=2)+'\n')
 print(digest)
if __name__=='__main__':main()
