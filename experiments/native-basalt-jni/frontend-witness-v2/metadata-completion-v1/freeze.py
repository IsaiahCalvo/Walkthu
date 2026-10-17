"""MIT. Source/metadata-only saved-completion plan. No saved controls or compiler executed."""
import ast,hashlib,json
from pathlib import Path
H=Path(__file__).resolve().parent;V2=H.parent;ROOT=Path('/workspace/scratch/indoor-runtime');OLD=Path('/workspace/scratch/native-basalt-jni-external/frontend-witness-v2-contract-v2');PY='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12'
sha=lambda b:hashlib.sha256(b).hexdigest()
def pin(path):
 p=Path(path);b=p.read_bytes();return {'bytes':len(b),'sha256':sha(b),'realpath':str(p.resolve())}
for p in H.glob('*.py'):ast.parse(p.read_bytes())
contract=V2/'smoke-plan.json';cb=contract.read_bytes();assert sha(cb)=='a8395e50d1725950c2224266100004f2274e9190908a25dec9bc38c818f86d29';c=json.loads(cb)
pending=OLD/'receipt.json';pb=pending.read_bytes();assert sha(pb)=='d78a442a920a5e5d95028eba3ddd5e190baa8701f9a9f089435a9535bd2805c5';r=json.loads(pb)
inventory=V2/'results/contract-v2/saved-output-pins.json';assert pin(inventory)['sha256']=='03193711e3b958a04c86a13cdc75f22e6f1be19e30ed65af789435bdd616f857'
small={str(p):pin(p)for p in H.iterdir()if p.is_file()and p.name not in ['stage-plan.json','wrapper-plan.json']};small[str(contract)]=pin(contract);small[str(inventory)]=pin(inventory);small[str(V2/'results/contract-v2/summary.json')]=pin(V2/'results/contract-v2/summary.json')
plan={'schema':'walkthu-native-v2-child-free-saved-completion-plan/v1','released':False,'status':'UNRELEASED','prior_actual_failed_wall_s':209.960,'original180_result':'FAILED','new_wrapper_whole_s':90,'new_child_execution_s':80,'cumulative_ceiling_s':300,'declared_CPU_affinity':[3],'maximum_new_observed_wall_s':90.040,'source_tool_pins':c['source_and_tools'],'small_source_pins':small,'old_output':str(OLD),'old_cwd':str(V2),'old_pending_receipt':{'path':str(pending),'sha256':sha(pb)},'saved_output_inventory':{'path':str(inventory),**pin(inventory)},'old_job_PGs':[row['pid']for row in r['phases']],'old_outer_zombie':{'PID':426916,'PPID':1,'PGID':426915,'start_ticks':18075869,'state':'Z'},'admitted_path_set_constructed_once':True,'controls_rerun':False,'compiler_rerun':False,'estimator_executed':False,'Android_executed':False,'own512MiB_is_forecast_not_enforced_RSS':True,'own_RSS_coverage':'UNKNOWN','original_final_cleanup_and_sourcepost_not_rewritten':True}
(H/'stage-plan.json').write_text(json.dumps(plan,indent=2)+'\n');stage_sha=pin(H/'stage-plan.json')['sha256']
helper=ROOT/'experiments/native-realtime-budget';imports=Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
paths=[Path(PY),H/'complete.py',H/'freeze.py',H/'stage-plan.json',contract,inventory,pending,V2/'results/contract-v2/summary.json',helper/'supervise.py',helper/'process_limits.py',imports/'run_trace.py',imports/'continuity/resource_watch.py']
inputs=[{'path':str(p),'bytes':pin(p)['bytes'],'sha256':pin(p)['sha256']}for p in paths]
base=Path('/tmp/walkthu-frontend-witness-v2-metadata-v1')
wrapper={'schema':'walkthu-native-saved-metadata-wrapper/v1','released':False,'command':[PY,'-B',str(H/'complete.py'),'--plan-sha256',stage_sha,'--output',str(base/'stage')],'cwd':str(H),'inputs':inputs,'declared_CPU_affinity':[3],'whole_s':90,'execution_s':80,'file_cap_bytes':16*1024**2,'output_cap_bytes':32*1024**2,'additional_reservation_bytes':2560*1024**2,'reservation_breakdown':{'own_forecast':512*1024**2,'root':256*1024**2,'safety':256*1024**2,'active_APK_forecast':1536*1024**2},'cumulative_previous_failed_s':209.960,'cumulative_limit_s':300,'new_actual_tool_whole_must_not_exceed_s':90.040,'original_failed_outer_zombie_preserved':True,'no_compiler_controls_or_kernel':True}
(H/'wrapper-plan.json').write_text(json.dumps(wrapper,indent=2)+'\n');print(json.dumps({'stage_plan_sha256':stage_sha,'wrapper_plan_sha256':pin(H/'wrapper-plan.json')['sha256'],'root_wrapper_sha256':pin(helper/'supervise.py')['sha256'],'source_only':True,'saved_controls_not_rerun':True}))
