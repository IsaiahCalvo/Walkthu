"""MIT. Source + existing tool metadata only; no provided images or test execution."""
import hashlib
import json
from pathlib import Path

R=Path(__file__).resolve().parent
H=R.parent
ROOT=Path('/workspace/scratch/indoor-runtime')

def sha(body):
    return hashlib.sha256(body).hexdigest()

def pin(path):
    path=path.resolve();body=path.read_bytes()
    return {'realpath':str(path),'bytes':len(body),'sha256':sha(body)}

def main():
    base=json.loads((H/'plan.json').read_text())
    python=base['python']
    source=[R/name for name in ['research_cap.py','research-owner.py','research-owner-derivation.json',
            'owner.py','cap-controls.py','cap-counts.py','cap-fixture905.json','observe-cap-controls.py','freeze-cap-controls.py']]
    source.extend([ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py',ROOT/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/verification.py'])
    pins={str(p.resolve()):pin(p) for p in source}
    for item in base['tools'].values():
        path=Path(item['path'])
        if str(path)==python or path.name in ['bash','timeout']:
            assert path.stat().st_size==item['bytes'] and str(path.resolve())==item['realpath']
            pins[str(path)]={key:item[key] for key in ['realpath','bytes','sha256']}
    assert python in pins
    plan={'schema':'provided-streaming320-long601-cap8-owned-plan/v1','receipt_schema':'provided-streaming320-long601-cap8-owned/v1',
          'status':'source-prepared-runtime-held','root_execution_lease':None,'cpu':3,
          'whole_cap_s':120,'work_cap_s':100,'owned_rss_bytes':536870912,'physical_estimate_bytes':536870912,
          'anticipated_minor_reserve_bytes':1879048192,'output_cap_bytes':8388608,
          'module_root':str(H),'build_config_fields':[],'actual_controls_expected':8,
          'complete_OS_Python_stdlib_DSO_attestation':None,'provided_images_or_geometry':False,
          'original_generic16MiB_and_all_old1043_source_pins_changed':False,
          'commands':[
           {'label':'researchCap8','cap_s':45,'argv':[python,'-B',str(R/'cap-controls.py')]},
           {'label':'actual8counts','cap_s':10,'argv':[python,'-B',str(R/'cap-counts.py'),'{OUT}']}],
          'inputs':dict(sorted(pins.items()))}
    body=(json.dumps(plan,sort_keys=True,indent=2)+'\n').encode();(R/'cap-controls-plan.json').write_bytes(body)
    print(json.dumps({'cap_controls_plan_sha256':sha(body),'pins':len(pins),'authored_controls_UNRUN':8,'numeric_or_image_execution':False}))

if __name__=='__main__':
    main()
