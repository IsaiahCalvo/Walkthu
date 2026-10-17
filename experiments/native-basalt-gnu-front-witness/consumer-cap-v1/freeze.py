# SPDX-License-Identifier: MIT
"""Pure metadata recipe: no tool/object/header bodies or public vectors read."""
import ast,hashlib,json,sys
from pathlib import Path
H=Path(__file__).resolve().parent;BASE=H.parent
BUILD=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/actual-v2');OUT=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/consumer-cap-build-v2')
def pin(p):
 p=Path(p);b=p.read_bytes();return {'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'realpath':str(p.resolve())}
def main():
 dest=H/'plan-v2.json'
 if dest.exists():raise ValueError('fresh-plan-only')
 b=json.loads((BUILD/'build-evidence.json').read_bytes());rp=json.loads((BASE/'runtime-v1/plan-v2.json').read_bytes());pins=dict(rp['pins'])
 for p in [H/'run.py',H/'worker.py',H/'freeze.py',H/'test_cap.py',H/'consumer.cpp',H/'README.md',BASE/'runtime-v1/plan-v2.json',BASE/'results/runtime-v2-failed/tool-terminal.json'] :pins[str(p.absolute())]=pin(p)
 for p in H.glob('*.py'):ast.parse(p.read_text(),filename=str(p))
 canonical='/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/consumer.cpp';source=str((H/'consumer.cpp').resolve());oldsource=str((BASE/'consumer.cpp').resolve());oldobj=str(BUILD/'consumer.cpp.o');newobj=str(OUT/'consumer.o')
 jobs={r['name']:r for r in b['commands']};pre=list(jobs['consumer.cpp-preflight']['argv']);compile=list(jobs['consumer.cpp-compile']['argv']);link=list(jobs['link']['argv'])
 for argv in [pre,compile]:
  if argv[-1]!=oldsource:raise ValueError('actual-old-consumer-source-command')
  argv[-1]=source
 for flag,value in [('-MF',str(OUT/'consumer.pre.d')),('-MT',newobj)]:pre[pre.index(flag)+1]=value
 for flag,value in [('-o',newobj),('-MF',str(OUT/'consumer.o.d'))]:compile[compile.index(flag)+1]=value
 if link.count(oldobj)!=1:raise ValueError('exact-old-object-once')
 link=[newobj if v==oldobj else str(OUT/'walkthu_front_witness')if v==str(BUILD/'walkthu_front_witness')else '-Wl,-Map='+str(OUT/'link.map')+',--trace'if v=='-Wl,-Map='+str(BUILD/'link.map')+',--trace'else '-Wl,--dependency-file='+str(OUT/'link.d')if v=='-Wl,--dependency-file='+str(BUILD/'link.d')else v for v in link]
 expected=set(b['actual_fresh_compilation']['consumer.cpp']['header_pins']);
 if canonical not in expected or oldsource not in expected:raise ValueError('old-measured-wrapper-and-include-closure')
 expected.remove(canonical);expected.remove(oldsource);expected.add(source)
 order=[newobj if v==oldobj else v for v in b['actual_link_order']]
 if len(order)!=22 or order[0]!=newobj or len(set(order))!=22:raise ValueError('frozen22-order')
 linkpins=dict(b['actual_link_inputs']);del linkpins[oldobj]
 p={'schema':'walkthu-GNU-v2-single-consumer-cap-build-plan/v1','status':'frozen-unexecuted','output':str(OUT),'pins':pins,'entry_pin':pin(H/'run.py'),'canonical_source':canonical,'consumer_source':source,'preflight_argv':pre,'compile_argv':compile,'link_argv':link,'expected_preflight_paths':sorted(expected),'ordered_objects':order,'link_input_pins':linkpins,'source_delta':'one-opaque-metadata-cap-65536-to1048576','reused_GNU_objects':21,'fresh_GNU_TUs':1,'math_TUs_compiled':0,'estimator_execution':False,'whole_s':180,'budgets_s':[145,15,15,5],'cpu':3,'AS_bytes':2*1024**3,'forecast_bytes':1536*1024**2,'output_cap_bytes':64*1024**2,'output_admission_bytes':224*1024**2,'source_reserve_bytes':128*1024**2,'tmp_reserve_bytes':512*1024**2,'joint_reserve_cli_required':True,'unchanged_case_sha256':rp['case']['sha256'],'actual_failed_runtime_plan_sha256':hashlib.sha256((BASE/'runtime-v1/plan-v2.json').read_bytes()).hexdigest(),'expected_derivation_metadata_schema':'walkthu-native-public320-derivation/v1','observed_derivation_document_bytes':881319,'actual_estimator_or_GT_execution':False}
 dest.write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(dest)['sha256'],'pins':len(pins),'expected_consumer_deps':len(expected),'actual_compile_or_data_execution':False}))
if __name__=='__main__':main()
