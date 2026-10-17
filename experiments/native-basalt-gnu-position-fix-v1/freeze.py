# SPDX-License-Identifier: MIT
"""Source/metadata freeze only: no source trajectory, raw pose or GT body read."""
import ast,hashlib,json,sys
from pathlib import Path
H=Path(__file__).resolve().parent;ROOT=Path('/workspace/scratch/indoor-runtime');M=1024**2
OUT=Path('/workspace/scratch/native-basalt-gnu-position-fix-external')
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OLD=H.parent/'native-basalt-gnu-front-witness/analysis-v1/plan-v2.json'
def pin(p):
 p=Path(p);d=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(M),b''):d.update(b);n+=len(b)
 return {'path':str(p.absolute()),'realpath':str(p.resolve()),'bytes':n,'sha256':d.hexdigest()}
def main():
 if (H/'plan.json').exists():raise ValueError('immutable-fresh-plan-only')
 old=json.loads(OLD.read_bytes());metric=ROOT/'experiments/native-basalt-gnu-accuracy-v1/results/actual601-v1';prior=json.loads((metric/'plan.json').read_bytes());pins={}
 for path,v in old['source_pins'].items():
  if path.startswith(str(ROOT/'node_modules'))or path==str(NODE):pins[path]={k:v[k]for k in ['bytes','sha256','realpath']}
 def add(path):
  v=pin(path);pins[v['path']]={k:v[k]for k in ['bytes','sha256','realpath']};return v
 for p in H.iterdir():
  if p.is_file()and p.suffix in ['.py','.ts','.md']or p.is_file()and p.name=='LICENSE':add(p)
 for p in [ROOT/'packages/shared/src/indoor'/n for n in ['engine.ts','registration.ts','types.ts']]:add(p)
 for p in [ROOT/'experiments/native-basalt-gnu-accuracy-v1'/n for n in ['runner_inputs.py','raw_adapter.py']]:add(p)
 add(ROOT/'experiments/basalt-optimizer-admission/classify.py');add(ROOT/'apps/mobile/src/features/capture/original-flow-viewer-source.ts');add(metric/'plan.json');add(metric/'receipt.json');add(metric/'tool-terminal.json');add(metric/'publication.json')
 for path in [str(Path(sys.executable)),str(Path('/workspace/scratch/rgbd-odometry-venv/bin/python')),str(ROOT/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')]:add(path)
 for p in H.glob('*.py'):ast.parse(p.read_text(),filename=str(p))
 tsc=ROOT/'node_modules/typescript/lib/tsc.js';esbuild=ROOT/'node_modules/esbuild/bin/esbuild';node_prefix=[str(NODE),'--max-old-space-size=384']
 def jobs(stage):
  out=OUT/(stage+'-v1');target=H/('position-fix.test.ts'if stage=='controls'else'experiment.ts');filename='tests.cjs'if stage=='controls'else'experiment.cjs'
  result=[{'name':'strict-types','argv':[*node_prefix,str(tsc),'--noEmit','--strict','--skipLibCheck','--target','ES2022','--module','commonjs','--moduleResolution','node','--esModuleInterop','--types','node','--typeRoots',str(ROOT/'node_modules/@types'),'--lib','ES2022,DOM',str(H/'position-fix.ts'),str(H/'experiment.ts'),str(H/'position-fix.test.ts')],'cap_s':45},
   {'name':'bundle','argv':[str(esbuild),str(target),'--bundle','--platform=node','--target=node22','--format=cjs','--outfile='+str(out/filename),'--metafile='+str(out/'bundle.meta.json')],'cap_s':15}]
  if stage=='controls':result.extend([{'name':'node-controls','argv':[*node_prefix,'--test','--test-concurrency=1',str(out/filename)],'cap_s':45},{'name':'python-controls','argv':[sys.executable,'-B','-m','unittest','discover','-s',str(H),'-p','test_reference_positions.py','-v'],'cap_s':15}])
  return result
 p={'schema':'walkthu-GNU-position-only-registration-plan/v1','status':'source-frozen-unexecuted','cwd':str(ROOT),'pins':pins,'entry_sha256':pin(H/'run.py')['sha256'],'stages':{'controls':{'output':str(OUT/'controls-v1'),'commands':jobs('controls'),'budgets_s':[70,10,6,4],'forecast_bytes':512*M},'actual':{'output':str(OUT/'actual-v1'),'commands':jobs('actual'),'budgets_s':[150,12,12,6],'forecast_bytes':1024*M}},'node_prefix':node_prefix,'root_input_helper':str(ROOT/'experiments/native-basalt-gnu-accuracy-v1/runner_inputs.py'),'raw_inputs':prior['raw_inputs'],'reference':prior['reference'],'prior_metric_receipt':pin(metric/'receipt.json'),'prior_metric_tool':pin(metric/'tool-terminal.json'),'prior_metric_publication':pin(metric/'publication.json'),'queries':601,'source_chords_m':[.5,1],'page':{'width_px':10000,'height_px':10000,'metres':100,'centre_pct':.5,'x':'author-reference-world-X-right','y':'author-reference-world-Y-up-reflected-to-page-down','origin':'author-reference-zero','future_fit_or_recenter':False},'oracle_positions_per_independent_chord':2,'reference_orientation_or_Z_parsed':False,'reference_bracket_ns':20_000_000,'clock_offset_ns':0,'source_selection_sealed_before_oracle':True,'predictions_sealed_before_future_metric_reference':True,'conditional_variants':['normal','missing-second','late-second1001ms','coincident-second','wrong-second-X-plus1m'],'strict_unknown_plane_refusal':True,'physical_up_or_floor_qualified':False,'new_estimator_queries':0,'prefixes':[1,8,32,128,300],'source_threshold_or_policy_tuning':False,'max_output_bytes':32*M,'max_file_bytes':16*M,'output_admission_bytes':192*M,'tmp_reserve_bytes':512*M,'source_reserve_bytes':128*M,'joint_resource_reserve_required':True,'expected_authored_controls':17,'public_raw_or_reference_body_read_during_freeze':False}
 (H/'plan.json').write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(H/'plan.json')['sha256'],'source_and_tool_pins':len(pins),'reference_or_raw_body_read':False,'actual_execution':False}))
if __name__=='__main__':main()
