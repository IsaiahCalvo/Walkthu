"""MIT source/cache freeze only. No compiler, estimator, image or GT execution."""
from pathlib import Path
import hashlib,json
HERE=Path(__file__).resolve().parent;ROOT=HERE.parent.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):
 p=Path(p);return{'path':str(p.resolve()),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 runtime=json.loads((ROOT/'experiments/basalt-frontend-pipeline/lifecycle/runtime-plan.json').read_text())['runtime'];prior=Path('/tmp/walkthu-basalt-frontend-pipeline-external/lifecycle-build-c81d530c-8814-41d6-a4a9-15f65312b179');r=json.loads((prior/'receipt.json').read_text());lp=json.loads((ROOT/'experiments/basalt-frontend-pipeline/lifecycle/plan.json').read_text());hand=json.loads((ROOT/'experiments/basalt-original-native-raster-480/results/run-2b837f74-72bd-4c91-b989-f3a844b4e9b7/sealed-handoff.json').read_text())
 sourcefiles=[p for p in sorted(HERE.iterdir())if p.is_file()and p.name not in['trace-template.json','debug-build-plan.json']]
 sourcefiles += [ROOT/'experiments/basalt-frontend-pipeline/abi-tape.mjs',prior/'receipt.json',ROOT/'experiments/basalt-frontend-pipeline/lifecycle/plan.json']
 sdk=Path(lp['original_sdk_verifier']);sourcefiles.append(sdk);sourcefiles+=list((sdk.parent.parent/'basalt-vio-wasm').glob('*.py'))+[sdk.parent/'results/build-plan.json']
 sourcefiles.append(Path('/tmp/walkthu-basalt-original-native-raster-480-external/run-2b837f74-72bd-4c91-b989-f3a844b4e9b7/tracking240-nominal/provided-config.json'))
 template={'schema':'research-debug-wrapper-exact-original601-tape-prefix-v1','status':'actualmodulepin-filled-only-after-successful-build','sources':[pin(p)for p in sourcefiles],'node':runtime['node'],'module':runtime['module'],'original_module_sha256':runtime['module']['sha256'],'host':runtime['host'],'cases':{k:{'raw':v['raw.jsonl'],'tape':v['abi-tape.jsonl']}for k,v in hand['profiles'].items()},'whole_cap_s':600,'execution_cap_s':580,'expected_per_case':310,'expected_emissions':620,'controls_count':9,'no_GT':True,'no_policy_or_physical_qualification':True}
 (HERE/'trace-template.json').write_text(json.dumps(template,indent=2)+'\n');sourcefiles.append(HERE/'trace-template.json')
 compile=r['commands'][1]['argv'][:];oldcpp=next(v for v in compile if v.endswith('/reactor.cpp'));oldobj=compile[compile.index('-o')+1];olddep=compile[compile.index('-MF')+1];compile=[str(HERE/'debug-reactor.cpp')if v==oldcpp else'@FOLDER@/debug-reactor.o'if v==oldobj else'@FOLDER@/debug-reactor.d'if v==olddep else v for v in compile];compile.insert(compile.index('-c'),'-DWALKTHU_SOLVER_DEBUG=1')
 oldlink=r['commands'][2]['argv'][:];oldout=oldlink[oldlink.index('-o')+1];baseline=[v if v!=oldout else'@FOLDER@/baseline/reactor.wasm'for v in oldlink];debuglink=[v if v not in[oldout,oldobj]else'@FOLDER@/reactor.wasm'if v==oldout else'@FOLDER@/debug-reactor.o'for v in oldlink]
 known=dict(r['actual_compile_dependencies']);observed_old_wrapper=None
 for v in oldlink:
  if v.endswith('.o')or v.startswith('-Wl,--allow-undefined-file='):
   p=Path(v.split('=',1)[1]if v.startswith('-Wl,')else v);d=sha(p)
   admitted=lp['known_sha256'].get(str(p))==d or lp['known_sha256'].get(str(p.resolve()))==d
   if not admitted:
    if str(p)!=oldobj:raise ValueError('old-math-or-bridge-not-admitted')
    observed_old_wrapper={'path':str(p),'sha256':d,'identity_basis':'observed-completed-driver-object; not prior-plan cache; wholeoriginal659-byte-exact-relink mandatory before newcompile'}
   known[str(p)]=d
 for p,d in known.items():
  if sha(p)!=d:raise ValueError('olddependency-current-drift')
 plan={'schema':'research-debug-wrapper-one-TU-v1','status':'source-before-compilation','sources':[pin(p)for p in sourcefiles],'known_sha256':known,'node':runtime['node'],'host':runtime['host'],'baseline_module':runtime['module'],'source_tape':hand['profiles']['tracking240']['abi-tape.jsonl'],'compile':compile,'baseline_link':baseline,'debug_link':debuglink,'sdk_command':[runtime['python']['path'],str(sdk)],'whole_cap_s':600,'execution_cap_s':570,'new_compiled_units':1,'math_objects_reused':15,'baseline_old_wrapper_current_pin':observed_old_wrapper,'no_numerical_equations_or_policy_changes':True,'no_GT':True}
 (HERE/'debug-build-plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'build_plan_sha256':sha(HERE/'debug-build-plan.json'),'known_inputs':len(known),'sources':len(plan['sources']),'build_only_no_execution':True}))
if __name__=='__main__':main()
