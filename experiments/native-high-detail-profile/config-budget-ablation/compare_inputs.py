"""MIT. Postsealed config-only comparison; no GT/estimator, no coordinates in output."""
from pathlib import Path
import hashlib,json,sys,signal,time
started=time.monotonic();signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError("pure-input-compare60")));signal.alarm(60)
H=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def read_pin(item):
 p=Path(item['path']);b=p.read_bytes()
 if len(b)!=item['bytes']or sha(b)!=item['sha256']:raise ValueError('sealed-input-identity:'+str(p))
 return b
plan=json.loads((H/'plan.json').read_text());new_seal_path=Path(sys.argv[1]);out=Path(sys.argv[2])
new_seal=json.loads(new_seal_path.read_text())
if new_seal['sourcePlan']['sha256']!=sha((H/'plan.json').read_bytes()):raise ValueError('variant-plan-binding')
read_pin(plan['baselineComparison']['sourcePlan']);read_pin(plan['baselineComparison']['publication'])
old={x['path']:x for x in plan['baselineComparison']['externalFiles']}
results={};total=0
for case in plan['cases']:
 name=case['name'];base=next(x for p,x in old.items()if p.endswith('/'+name+'/raw.jsonl'))
 variant=new_seal['cases'][name];confirmed=variant['completed'];target=case['expectedFrames']
 if confirmed>target:raise ValueError('denominator-overflow')
 if variant['rows']is None:
  results[name]={'expected':target,'compared':0,'unknown':target,'allComparedInputsEqual':None};continue
 original=read_pin(base).splitlines();current=read_pin(variant['rows']).splitlines()
 if len(original)!=target or len(current)<confirmed:raise ValueError('sealed-case-row-count')
 digest_old=hashlib.sha256();digest_new=hashlib.sha256()
 for i in range(confirmed):
  if len(original[i])>1048576 or len(current[i])>1048576:raise ValueError('bounded-row')
  a=json.loads(original[i])['input'];b=json.loads(current[i])['input']
  if a!=b or a['input_ordinal']!=i or a['source_camera_index']!=i*case['step']:raise ValueError('actual-config-ablation-input-difference')
  # Includes exact source clocks/ordinals, all paired IMU values+units/hash, original
  # image+transformed pixel hashes and selected source index; never output these.
  canon=lambda x:json.dumps(x,sort_keys=True,separators=(',',':'),allow_nan=False).encode()+b'\n'
  digest_old.update(canon(a));digest_new.update(canon(b))
 total+=confirmed;results[name]={'expected':target,'compared':confirmed,'unknown':target-confirmed,'allComparedInputsEqual':True,'normalizedSourceInputSha256':digest_new.hexdigest(),'baselineSourceInputSha256':digest_old.hexdigest()}
 read_pin(base);read_pin(variant['rows'])
result={'schema':'high-detail-config15-vs-sealed7-input-comparison/v1','variantSourceWholeStatus':new_seal['sourceWholeStatus'],'expectedPairs':610,'comparedPairs':total,'unknown':610-total,'cases':results,'baselinePassNotReused':True,'GTRead':False,'estimatorRerun':False,'baselineMaps':0,'newMaps':'only separately frozen all4-schedule post evaluator may determine'}
result['wholeSeconds']=time.monotonic()-started
out.write_text(json.dumps(result,indent=2)+'\n');signal.alarm(0);print(json.dumps({'status':'postsealed-input-comparison-completed','compared':total,'unknown':610-total}))
