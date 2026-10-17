"""MIT. Reuse existing verified closure metadata. Source-only, no binary/image import/hash."""
import hashlib,json,pathlib
H=pathlib.Path(__file__).resolve().parents[1];C=H/'controls';ROOT=pathlib.Path('/workspace/scratch/indoor-runtime');sha=lambda b:hashlib.sha256(b).hexdigest();pins={}
def pin(p):
 p=pathlib.Path(p);b=p.read_bytes();pins[str(p)]={'realpath':str(p.resolve()),'bytes':len(b),'sha256':sha(b)}
base=json.loads((H/'plan.json').read_text());old=json.loads((H.parent/'controls/plan.json').read_text())
for item in base['source_inputs']:pin(item['path']);assert pins[item['path']]['sha256']==item['sha256']
for p in [H/'plan.json',C/'command.py',C/'freeze.py',C/'README.md',C/'owner.py']:pin(p)
for path,item in old['inputs'].items():
 if '/site-packages/numpy' in path:
  p=pathlib.Path(path);assert p.is_file()and p.stat().st_size==item['bytes']and str(p.resolve())==item['realpath'];pins[path]=item
for name in ['node','python']:
 item=base['tools'][name];p=pathlib.Path(item['path']);assert p.stat().st_size==item['bytes']and str(p.resolve())==item['realpath'];pins[str(p)]={k:item[k]for k in ['realpath','bytes','sha256']}
runner=ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for p in [runner,runner.parent/'verification.py',H.parent/'controls/plan.json']:pin(p)
plan={'schema':'ordinal-public320-authored18-plan/v1','receipt_schema':'ordinal-public320-authored18-owned/v1','status':'source-only-awaiting-root-lease','cpu':1,'whole_cap_s':120,'work_cap_s':100,'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'output_cap_bytes':8388608,'module_root':str(H),'build_config_fields':[],'counts':{'port':8,'packet':5,'projection':4,'inverse':1,'total':18},'public_image_or_GT_or_solver_execution':False,'numpy_authored_projection_only':True,'projection_process_AS_bytes':2147483648,'AS_is_RSS_or_aggregate_quota':False,'runtime_OS_stdlib_DSO_closure_known':False,'runner':str(runner),'root_execution_lease':None,'anticipated_joint_minor_reserve_bytes':3489660928,'minor_reserve_components':{'root_full_gate_forecast_bytes':3221225472,'source_only_joint_bytes':268435456},'minor_reserve_is_configurable_CLI_not_reservation':True,'commands':[{'label':label,'cap_s':cap,'argv':[base['python'],'-B',str(C/'command.py'),mode]+(['{OUT}']if mode=='counts'else[])}for label,cap,mode in [('portPacket13',30,'port-packet'),('projection4',30,'projection'),('inverse1',15,'inverse'),('actual18counts',10,'counts')]],'inputs':dict(sorted(pins.items()))}
body=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(C/'plan.json').write_bytes(body);print(json.dumps({'controls_plan_sha256':sha(body),'pins':len(pins),'expected_UNRUN':18,'images_binary_bodies_or_numerics_opened':False}))
