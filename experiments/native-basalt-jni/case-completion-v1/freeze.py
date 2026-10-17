"""MIT. Freeze already executed case/log metadata; no control, parser, validator or kernel execution."""
import ast,hashlib,json
from pathlib import Path
H=Path(__file__).resolve().parent;F=H.parent/'full-build';OLD=Path('/workspace/scratch/native-basalt-jni-external/gnu-public-run-v1')
def pin(p):
 p=Path(p);h=hashlib.sha256()
 with p.open('rb')as f:
  for b in iter(lambda:f.read(1024**2),b''):h.update(b)
 return {'bytes':p.stat().st_size,'sha256':h.hexdigest(),'realpath':str(p.resolve())}
def ref(p):return {'path':str(p),'sha256':pin(p)['sha256']}
for p in [H/'complete.py',H/'framing.py']:ast.parse(p.read_bytes())
r=json.loads((OLD/'receipt.json').read_bytes());assert pin(OLD/'receipt.json')['sha256']=='233eac437d6f212662324c8bc58322c6486447ea0cb9ab65148ac3a8b2ea50e1'
casefile=Path('/workspace/scratch/native-basalt-jni-external/gnu-public-case-v1/case/case.json');assert pin(casefile)['sha256']=='ed1742662594c23467d6e7dd28e20977cfc4763a609a7623c58cbabd9899658b'
case=json.loads(casefile.read_bytes());hostfile=Path('/workspace/scratch/native-basalt-jni-external/gnu-full-host-v1/host/walkthu_basalt_host');assert pin(hostfile)['sha256']=='f932aa71d3d383dc072816e5e0abf55b1a9cdc27b107faf0e4adb1f15031b0cc'
depplan=json.loads((H.parent/'dependency-completion-v1/plan.json').read_bytes());hostreceipt=Path('/workspace/scratch/native-basalt-jni-external/gnu-build-completion-v1/receipt.json');build=json.loads(hostreceipt.read_bytes());prepplan=json.loads((F/'case-preparation-plan.json').read_bytes())
obs=H/'original-tool-observation.json';obs.write_text(json.dumps({'provenance':'Agent serialization of tool session7338 actual terminal andexit1, not runner-created/byte-exact stream','actual_exit_code':1,'receipt_sha256':pin(OLD/'receipt.json')['sha256'],'terminal_status':'failed','post_publication_s_lower_bound':2.9455402070016135,'cumulative_post_publication_s_lower_bound':2.945541241002502,'GNU_time_real_s_rounded':3.03,'prior_charged_wall_s':3.040},indent=2)+'\n')
files=[H/'complete.py',H/'framing.py',H/'freeze.py',H/'README.md',obs,F/'plan.json',F/'case-run-plan.json',F/'validate_case.py',OLD/'receipt.json',OLD/'consumer.log',casefile,hostfile,hostreceipt,Path('/workspace/scratch/native-basalt-jni-external/gnu-public-case-v1/receipt.json'),Path('/tmp/walkthu-native-gnu-first-case-run-admission-v1.json'),Path(case['derivation']['evidence']['path']),*[Path(v['path'])for v in case['model'].values()],*[Path(f['gray']['path'])for f in case['frames']]]
fixed={str(p):pin(p)for p in files};fixed.update(build['actual_link_inputs']);fixed.update(prepplan['extra_inputs'])
plan={'schema':'walkthu-native-basalt-case-completion-plan/v1','released':False,'stage':'saved-first8-protocol-framing-and-exact-validation','parent_plan':ref(F/'plan.json'),'original_stage_plan':ref(F/'case-run-plan.json'),'original_receipt':ref(OLD/'receipt.json'),'original_tool_observation':ref(obs),'original_error':r['error'],'prior_charged_wall_s':3.040,'whole_cap_s':120,'work_cap_s':100,'forecast_additional_bytes':256*1024**2,'fixed_inputs':fixed,'measured_header_closure':depplan['measured_header_closure'],'license_record':depplan['license_record'],'original_group_ids':[v['pgid']for v in r['final_groups']],'case':ref(casefile),'host_elf':ref(hostfile),'consumer_log':str(OLD/'consumer.log'),'consumer_log_sha256':pin(OLD/'consumer.log')['sha256'],'framing_source':str(H/'framing.py'),'validator_source':str(F/'validate_case.py'),'authored_framing_negative_controls':6,'expected_actual_protocol_records':21,'expected_actual_inputs':8,'kernel_reruns':0,'output':'/workspace/scratch/native-basalt-jni-external/gnu-case-completion-v1'}
(H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan_sha256':pin(H/'plan.json')['sha256'],'fixed_inputs':len(fixed),'validator_unchanged_sha256':pin(F/'validate_case.py')['sha256'],'original_failure_preserved':True,'released':False}))
