"""MIT source-only method freeze; original current objects declared before new build."""
import hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=HERE.parent
ROOT=BASE.parent.parent
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
def main():
 old=json.loads((BASE/'plan.json').read_text());support=ROOT/'experiments/basalt-incremental-support'
 build=json.loads((support/'results/build.json').read_text());jobs=json.loads((support/'results/build-plan.json').read_text())['jobs']
 known=dict(old['native_closure_sha256'])
 for p in [support/'component-freeze.json',support/'method-freeze.json',Path(build['actual_header_receipt'])]:known.update(json.loads(p.read_text())['files_sha256'])
 commands=[]
 for name in ['wasm-reactor','wasm-link']:
  cmd=next(j['command'] for j in jobs if j['name']==name)
  cmd=[str(HERE/'reactor.cpp')if v=='/workspace/scratch/basalt-incremental-support-external/port/reactor.cpp'else '@FOLDER@/reactor.o'if v=='/workspace/scratch/basalt-incremental-support-external/build/wasm-reactor.o'else '@FOLDER@/reactor.wasm'if v=='/workspace/scratch/basalt-incremental-support-external/build/reactor.wasm'else v for v in cmd]
  if name=='wasm-reactor':cmd.extend(['-MD','-MF','@FOLDER@/reactor.d'])
  commands.append(cmd)
 # Exact current new-build inputs not rewritten as historical preattestation.
 for cmd in commands:
  for arg in cmd:
   p=Path(arg)
   if arg.startswith('/') and p.is_file():known[str(p)]=sha(p)
 # The original observed output objects are reused unchanged, not reconstructed.
 sdk=Path(commands[0][0]).parent.parent
 selected_tool=[sdk/'bin/clang++',sdk/'bin/clang',sdk/'bin/wasm-ld',sdk/'bin/clang++.cfg']
 for p in selected_tool:
  if p.is_file():known[str(p)]=sha(p)
 sources=[*old['sources']]
 for p in [support/'results/build.json',support/'results/build-plan.json',support/'sdk.py',support/'component-freeze.json',support/'method-freeze.json',Path(build['actual_header_receipt'])]:
  sources.append({'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p),'role':'exact-reused-build-sdk-and-header-authority'})
 for p in sorted(HERE.iterdir()):
  if p.is_file() and p.name!='plan.json':sources.append({'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':sha(p),'role':'new-lifecycle-source'})
 value={'schema':'walkthu-frontend-lifecycle-plan-v1','contract':'strict-leaf-eligible-sticky-v1','commands':commands,'sources':sources,'known_sha256':known,'original_sdk_verifier':str(support/'sdk.py'),'native_frontend_plan_sha256':sha(BASE/'plan.json'),'native_frontend_build_receipt':'/tmp/walkthu-basalt-frontend-pipeline-external/build-053d9d00-b572-48f9-9fdf-61847968cf9c/receipt.json','native_frontend_build_sha256':'32934257adb7976188b684b7f1ffdda3cf69594e54a72b4ccaa4f712d1e510b7','runtime':old['runtime'],'execution_tree':str(BASE),'counts':old['counts'],'all_transactions':610,'build_whole_s':420,'build_execution_s':390,'public_whole_s':600,'public_execution_s':570,'disk_bytes':134217728,'original_source_clean_pins':old['original_source_clean_pins'],'positive_gates':[30,30,.05,8,3],'no_gt':True,'native_qualified':False}
 (HERE/'plan.json').write_text(json.dumps(value,indent=2)+'\n');print(sha(HERE/'plan.json'))
if __name__=='__main__':main()
