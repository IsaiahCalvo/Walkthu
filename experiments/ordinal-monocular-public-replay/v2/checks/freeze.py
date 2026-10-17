"""Small current-binding source freeze; no data/numerical/tool body execution."""
import hashlib,json,pathlib
C=pathlib.Path(__file__).resolve().parent;H=C.parent;ROOT=pathlib.Path('/workspace/scratch/indoor-runtime');base=json.loads((H/'plan.json').read_text());pins={}
def pin(p):
 p=pathlib.Path(p);b=p.read_bytes();pins[str(p)]={'realpath':str(p.resolve()),'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
for item in base['source_inputs']:pin(item['path'])
for p in [H/'plan.json',C/'commands.py',C/'README.md',C/'freeze.py',H/'runtime/owner.py']:pin(p)
runner=ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for p in [runner,runner.parent/'verification.py']:pin(p)
for tool in ['node','python']:
 p=base['tools'][tool];pins[p['path']]={k:p[k]for k in ['realpath','bytes','sha256']}
P=base['python'];command=C/'commands.py'
plan={'schema':'ordinal-public-v2-binding-source-plan/v1','receipt_schema':'ordinal-public-v2-eleven-binding-controls/v1','cpu':1,'whole_cap_s':180,'work_cap_s':150,'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,'output_cap_bytes':8388608,'module_root':str(H),'build_config_fields':[],'counts':{'copied_adapter':8,'current_inverse_source_lifecycle':3,'total':11},'public_image_or_GT_execution':False,'commands':[{'label':'binding11','cap_s':75,'argv':[P,'-B',str(command),'tests']},{'label':'actual11counts','cap_s':10,'argv':[P,'-B',str(command),'counts','{OUT}']}],'inputs':dict(sorted(pins.items())),'independent_outer':'GNU175TERM+5KILL plus monotonic/Bash/tool actualexit and3OOM counter check by independent caller','status':'UNRUN-awaiting-root-lease'}
raw=(json.dumps(plan,indent=2,sort_keys=True)+'\n').encode();(C/'plan.json').write_bytes(raw);print(json.dumps({'plan_sha256':hashlib.sha256(raw).hexdigest(),'pins':len(pins),'controls':11}))
