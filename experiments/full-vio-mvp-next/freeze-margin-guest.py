"""MIT. Freeze v3 resource-policy controls; previous actual v2 proof is unchanged."""
import hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
def item(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
old=json.loads((HERE/'fresh-guest-controls-plan.json').read_bytes())['pins'];files=[Path(p)for p in old]
files+=[HERE/n for n in('resource_margin.py','bind-margin-guest.py','test_margin_guest.py','freeze-margin-guest.py','run-margin-guest-controls.py','fresh-guest-controls-plan.json')]
pins={str(p):item(p)for p in sorted(set(files))};manifest=HERE/'margin-guest-source-pins.json';manifest.write_text(json.dumps(pins,indent=2,sort_keys=True)+'\n');pins[str(manifest)]=item(manifest)
plan={'schema':'walkthu-current-dual-guest-margin-controls/v3','JSON_is_execution_authorization':False,'argv':[str(Path(sys.executable).resolve()),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_margin_guest.py','-v'],'pins':pins,'controls':20,'limits':{'whole_seconds':45,'work_seconds':40,'cpu':[0],'own_bytes':256*1024**2,'other_bytes':int(4.5*1024**3),'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},'scope':'Preserved v2 actual-evidence controls plus initial/runtime floor, postcopy no-double-charge and actual generated math; source only, no SDK/AVD bodies or guest.'}
p=HERE/'margin-guest-controls-plan.json';p.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'pins':len(pins),'controls':20,'plan_sha256':item(p)['sha256']}))
