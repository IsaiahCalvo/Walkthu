"""MIT. Freeze full existing compiled closure before one generic wrapper build."""
from pathlib import Path
import argparse,hashlib,json
from prepare import PORT,PINS,HOST,HOST_SHA,derive,derive_host
HERE=Path(__file__).resolve().parent
BASE=Path('/tmp/walkthu-basalt-generic-context-external')
OLD_PLAN=Path('/tmp/walkthu-basalt-solver-health-external/continuity-build-plan-replay-closure-v8.json')
OLD_PLAN_SHA='05cd21b9dadf864f5572982471ee1f24630e6fe4c97b46afcf727d9dac173fc3'
RECEIPT=Path('/tmp/walkthu-basalt-solver-health-external/continuity-build-bc34f2b5-9526-4de3-91be-ff35967d7a92/receipt.json')
RECEIPT_SHA='b5380c90301ee69f10b7e6305d2c0b7ea6aca1fd79bb0b340bd90883af5813c9'
PREPARED=BASE/'source-9a714e43-0617-41c9-a930-55b4ba4bed14'
RECIPE=BASE/'compile-recipe-9a714e43.json'
RECIPE_SHA='b99448e7f28850f868c9306bb7ecebe117c08e42f2ae7e335b3b0357bd347231'
def sha(p):
 h=hashlib.sha256()
 with Path(p).open('rb')as f:
  for block in iter(lambda:f.read(65536),b''):h.update(block)
 return h.hexdigest()
def pin(p):return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p),'realpath':str(p.resolve())}
def known_dependency_set(paths,known):
 result={}
 for raw in paths:
  path=str(Path(raw).resolve())
  if path not in known:raise ValueError('unadmitted-precompile-dependency')
  if sha(Path(path))!=known[path]:raise ValueError('precompile-dependency-drift')
  result[path]=known[path]
 return result
def main():
 cli=argparse.ArgumentParser();cli.add_argument('--output',type=Path,required=True);cli.add_argument('--build-output',type=Path,required=True);a=cli.parse_args()
 target=a.build_output.resolve()
 if target.parent!=BASE or target.exists():raise ValueError('fresh-prospective-build-output')
 for p,expected in [(OLD_PLAN,OLD_PLAN_SHA),(RECEIPT,RECEIPT_SHA),(RECIPE,RECIPE_SHA)]:
  if sha(p)!=expected:raise ValueError('pinned-parent-evidence')
 old=json.loads(OLD_PLAN.read_text());actual=json.loads(RECEIPT.read_text());recipe=json.loads(RECIPE.read_text())
 if not(actual['passed']and actual['source_unchanged']and actual['remaining_owned']==[]and actual['baseline_byte_exact']and actual['tracking240_relink_byte_exact']):raise ValueError('successful-current-build-required')
 if actual['source_before']!=actual['source_after']:raise ValueError('whole-original-closure-map')
 known=dict(actual['source_before']);provenance={p:'actual05cd successful build before/after'+':'+RECEIPT_SHA for p in known}
 # Verify every prior input now; no fresh caller-digest admission of old headers.
 for name,digest in list(known.items()):
  if sha(Path(name))!=digest:raise ValueError('prior-compiled-input-drift')
 # All namespace copies, not just whichever seven files a current TU happened
 # to use. These 15 files must already be in the successful compiled closure.
 roots={str(Path(p).parents[1])for p in known if '/shim/tbb/'in p}
 roots.add('/workspace/scratch/basalt-vio-wasm-external/port/include')
 root_sets={}
 for name in sorted(roots):
  paths=[p for p in Path(name).rglob('*')if p.is_file()]
  if not paths:raise ValueError('nonempty-shim-root')
  for p in paths:
   if str(p)not in known or sha(p)!=known[str(p)]:raise ValueError('unadmitted-whole-shim-root')
  root_sets[name]=[str(p)for p in sorted(paths)]
 # Recompute generic derivation from original pinned inputs rather than trusting
 # a prepared proof's boolean. Every math/collector source remains identical.
 for name,digest in PINS.items():
  if sha(PORT/name)!=digest:raise ValueError('original-continuity-source')
 r,h,_=derive((PORT/'reactor.cpp').read_text(),(PORT/'residual_integration.h').read_text())
 host,_=derive_host(HOST.read_text())
 if sha(HOST)!=HOST_SHA or(PREPARED/'reactor.cpp').read_text()!=r or(PREPARED/'residual_integration.h').read_text()!=h or(PREPARED/'host-binary.js').read_text()!=host or(PREPARED/'generic_context.h').read_bytes()!=(HERE/'generic_context.h').read_bytes():raise ValueError('exact-source-derived-generic-port')
 # Explicitly include ALL generic files, including authored proof and builder
 # source. Plan stays external so it cannot recursively hash itself.
 for root,scope in [(HERE,'all-generic-source-and-proof-files'),(PREPARED,'all-source-derived-port-files')]:
  for p in sorted(root.rglob('*')):
   if p.is_symlink():raise ValueError('generic-source-symlink')
   if p.is_file():known[str(p)]=sha(p);provenance[str(p)]=scope
 for p in [OLD_PLAN,RECEIPT,RECIPE]:known[str(p)]=sha(p);provenance[str(p)]='pinned-successful-compiled-reuse-evidence'
 # Every path alias resolves into a pre-pinned equal-byte canonical namespace.
 aliases={}
 for name,digest in list(known.items()):
  canonical=str(Path(name).resolve())
  if canonical in known and known[canonical]!=digest:raise ValueError('canonical-path-hash-conflict')
  known[canonical]=digest;aliases[name]=canonical
  provenance.setdefault(canonical,'equal-byte canonical alias of '+name)
 # New header's standard headers all exist in the actual previous 480 depfile.
 previous=actual['dependency_evidence']['exploratory480-reactor']
 if not any(p.endswith('/cstdio')for p in previous):raise ValueError('cstdio-not-in-original-wrapper-closure')
 stages=[next(c for c in old['commands']if c['name']=='baseline-exact-link')]
 stages=[{'stage':'baseline-exact-link','command':stages[0]['command'],'cap_s':45}]+recipe['commands']
 reuse=[]
 for step,key,basename in [('estimator-reuse','wasm-estimator','wasm-estimator'),('support-bridge-reuse','wasm-bridge','wasm-bridge'),('residual-bridge-reuse','wasm-residual-bridge','wasm-residual-bridge')]:
  s=actual['steps'][step]
  if s['status']!='passed':raise ValueError('completed-object-only')
  object_path=RECEIPT.parent/(basename+'.o');depfile=RECEIPT.parent/(basename+'.d')
  if sha(object_path)!=s['object']['sha256']or sha(depfile)!=s['depfile']['sha256']:raise ValueError('current-completed-object-identity')
  dep=actual['dependency_evidence'][step]
  known_dependency_set(dep,known)
  reuse.append({'stage':step,'object':pin(object_path),'depfile':pin(depfile),'original_compiler_command':s['original_compiler_command'],'original_receipt':s['origin'],'compiled_input_sha256':dep})
 # Link existing successfully completed objects directly; no blind cache copy.
 old_to_current={s['object']['path']:reuse[i]['object']['path']for i,s in enumerate([actual['steps'][k]for k in ['estimator-reuse','support-bridge-reuse','residual-bridge-reuse']])}
 for stage in stages:
  stage['command']=[old_to_current.get(v,v)for v in stage['command']]
 for item in reuse:
  for key in ['object','depfile']:
   p=item[key]['path'];known[p]=item[key]['sha256'];provenance[p]='guarded completed object/depfile from actual b538 build'
 for name,digest in list(known.items()):
  canonical=str(Path(name).resolve())
  if canonical in known and known[canonical]!=digest:raise ValueError('canonical-path-hash-conflict')
  known[canonical]=digest;aliases[name]=canonical
  provenance.setdefault(canonical,'equal-byte canonical alias of '+name)
 plan={'schema':'basalt-generic-owned-context-build-plan-v1','status':'frozen-before-generic-compiler-output','ready':False,'build_output':str(target),'whole_s':600,'execution_s':540,'wrapper_cap_s':300,'compiler_AS_limit_bytes':2*1024**3,'compiler_AS_is_not_RSS_reservation':True,'helper_memory_estimate_bytes':256*1024**2,'helper_estimate_is_not_quota':True,'AS_rationale':{'prior_same_wrapper_individual_VmPeak_KiB':493240,'prior_individual_VmHWM_KiB':435256,'observation_is_not_aggregate_stage_peak':True},'resource_guard':{'conservative_limit_bytes':15*1024**3,'disk_reserve_bytes':512*1024**2,'sample_period_s':.5,'sampled_not_quota':True,'OOM_counter_delta_allowed':0},'output_cap_bytes':128*1024**2,'parent_plan':pin(OLD_PLAN),'successful_build_receipt':pin(RECEIPT),'known_sha256':known,'provenance_by_path':provenance,'alias_realpaths':aliases,'whole_shim_root_sets':root_sets,'generic_root':str(HERE),'generic_root_file_set':[str(p)for p in sorted(HERE.rglob('*'))if p.is_file()],'prepared_root':str(PREPARED),'tool_realpaths':old['tool_realpaths'],'reuse_objects':reuse,'stages':stages,'expected_baseline_sha256':old['baseline_module']['sha256'],'host':pin(PREPARED/'host-binary.js'),'prior_SDK_full_archive_verification':{'receipt':pin(RECEIPT),'log':pin(RECEIPT.parent/'sdk-verify.txt'),'regular_files_verified':12158,'extra_SDK_verifier_command_planned':False},'preflight_full_MD_before_compile':True,'unknown_preflight_dependency':'fail-before-wrapper-compile; no automatic admission','new_estimator_compiles':0,'new_bridge_compiles':0,'new_wrapper_compiles':1,'GT_read':False,'numerical_equations_modified':False,'registry_entries_admitted':0,'runtime_qualification':False,'generic_artifact_hash':None}
 with a.output.open('x')as f:f.write(json.dumps(plan,indent=2)+'\n')
 print(json.dumps({'plan_sha256':sha(a.output),'known_inputs':len(known),'shim_roots':{k:len(v)for k,v in root_sets.items()},'output':str(a.output)}))
if __name__=='__main__':main()
