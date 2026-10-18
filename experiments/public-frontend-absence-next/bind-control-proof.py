"""Bind completed-control evidence to a held full plan; never execution authorization."""
import hashlib,json,sys
from pathlib import Path
prepared,receipt,destination=map(Path,sys.argv[1:4])
plan=json.loads(prepared.read_text());body=receipt.read_bytes();proof=json.loads(body)
assert plan['schema']=='walkthu-public-observer-full905/v2' and plan['controlsProof'] is None
assert proof['success'] is True and proof['planSha256']==plan['requiredControlsPlanSha256']
assert proof['sourcePreHeld'] and proof['sourcePostHeld'] and not proof['remainingGroups'] and not proof['knownEpochsRemaining']
assert proof['oomBefore']==proof['oomAfter'] and len([s for s in proof['stages'] if s['name']=='controls' and s['exitCode']==0])==1
record={'path':str(receipt),'realpath':str(receipt.resolve()),'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
assert destination.is_absolute() and not destination.exists()
plan['controlsProof']=record;plan['pins'].append(record)
assert set(k for k in set(plan)|set(json.loads(prepared.read_text())) if plan.get(k)!=json.loads(prepared.read_text()).get(k))=={'controlsProof','pins'}
raw=(json.dumps(plan,indent=2)+'\n').encode();destination.write_bytes(raw)
print(json.dumps({'planSha256':hashlib.sha256(raw).hexdigest(),'controlsBound':True,'executionAuthorized':False,'rootAdmissionStillRequired':True}))
