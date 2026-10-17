# SPDX-License-Identifier: MIT
"""Metadata-only source freeze. Does not open public case/model/gray bodies."""
import ast,hashlib,json,sys
from pathlib import Path
H=Path(__file__).resolve().parent;BASE=H.parent
OUT=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/runtime-v3')
BUILD=Path('/workspace/scratch/native-basalt-gnu-front-witness-external/consumer-cap-build-v2')
def pin(path):
 p=Path(path);d=hashlib.sha256();n=0
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):d.update(b);n+=len(b)
 return {'path':str(p.absolute()),'bytes':n,'sha256':d.hexdigest(),'realpath':str(p.resolve())}
def main():
 dest=H/'plan.json'
 if dest.exists():raise ValueError('immutable-plan-version')
 source=json.loads((BASE/'source-plan-v5.json').read_bytes());build=json.loads((BUILD/'build-evidence.json').read_bytes());pins={}
 def add(path,v):
  old=pins.setdefault(path,{k:v[k]for k in ['bytes','sha256','realpath']})
  if old!={k:v[k]for k in ['bytes','sha256','realpath']}:raise ValueError('metadata-pin-conflict')
 def collect(v):
  if isinstance(v,dict):
   for k,x in v.items():
    if k.startswith('/')and isinstance(x,dict)and all(n in x for n in ['bytes','sha256','realpath']):add(k,x)
    else:collect(x)
  elif isinstance(v,list):
   for x in v:collect(x)
 collect(source);collect(build);collect(json.loads((BASE/'consumer-cap-v1/plan-v2.json').read_bytes()))
 for key,name in [('fresh_consumer_object','consumer.o'),('actual_depfile','consumer.o.d')]:add(str(BUILD/name),build[key])
 for p in [H/'run.py',H/'freeze.py',BASE/'consumer-cap-v1/plan-v2.json',H/'README.md',BASE/'source-plan-v5.json',BASE/'execution-plan-v3.json',BASE/'results/consumer-cap-build-v2/tool-observations.json',BUILD/'build-evidence.json',BUILD/'owner/receipt.json',BUILD/'worker.json',Path(sys.executable),Path('/workspace/scratch/rgbd-odometry-venv/bin/python'),Path('/workspace/scratch/indoor-runtime/experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')]:add(str(p.absolute()),pin(p))
 for p in H.glob('*.py'):ast.parse(p.read_text(),filename=str(p))
 elf={**build['ELF'],'path':build['ELF']['realpath']};add(elf['path'],elf)
 case={**{k:source['public_case'][k]for k in ['path','bytes','sha256']},'realpath':str(Path(source['public_case']['path']).resolve())}
 p={'schema':'walkthu-GNU-v2-fixed601-runtime-plan/v1','status':'frozen-unexecuted','output':str(OUT),'frames':601,'elf':elf,'case':case,'pins':pins,'entry_pin':{k:pin(H/'run.py')[k]for k in ['bytes','sha256','realpath']},'build_receipt':pin(BUILD/'build-evidence.json'),'build_outer':pin(BUILD/'owner/receipt.json'),'build_tool':pin(BASE/'results/consumer-cap-build-v2/tool-observations.json'),'whole_s':300,'budgets_s':[260,20,15,5],'consumer_cap_s':220,'derivation_document_cap_bytes':1024**2,'derivation_metadata_schema':'walkthu-native-public320-derivation/v1','expected_build_tool_status':'PASSED-GNU21reuse1fresh-derivation-cap-and-static-ELF-only','cpu':3,'AS_bytes':2*1024**3,'forecast_bytes':1536*1024**2,'output_cap_bytes':192*1024**2,'individual_file_cap_bytes':128*1024**2,'output_admission_bytes':352*1024**2,'tmp_reserve_bytes':512*1024**2,'source_reserve_bytes':128*1024**2,'joint_reserve_required':True,'resource_monitor_period_s':.5,'OS_hard_memory_or_time_quota_claim':False,'expected_actual_ABI_calls':1205,'expected_protocol_records':1207,'GT_or_scorer_or_policy_execution':False,'source_ordered_frozen_file_replay':True,'source_paced_or_realtime_qualification':False,'native_qualified':False,'physical_accuracy':None,'independent_all601_witness_AND_analysis_still_required':True}
 dest.write_text(json.dumps(p,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(dest)['sha256'],'pins':len(pins),'actual_runtime_or_public_input_body_read':False}))
if __name__=='__main__':main()
