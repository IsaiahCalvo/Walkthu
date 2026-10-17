"""MIT. Pin source-only binder and actual build metadata; never pin SDK image bodies."""
import hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/indoor-runtime/experiments/native-basalt-android-smoke')
def item(p):return {'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
own=['bind-fresh-guest.py','guest_build_evidence.py','dual_collector.py','failure_observation.py','forensic_destination.py','quarantine_avd_tmp.py','forensic-derivation.json','test_fresh_guest.py','freeze-fresh-guest.py','run-fresh-guest-controls.py']
canonical=['v2-direct/guest/bind_guest.py','v2-direct/guest/prepare_guest.py','guest/prepare_workspace_runtime.py','guest/cleanup_new_avd.py','v2-direct/guest/run_guest.py','v2-direct/guest/level1_audit.py','v2-direct/guest/dual_retention.py','v2-direct/dual_collector.py','v2-direct/ram-warm-guest/prepare_ram.py','v2-direct/ram-warm-guest/ram_watch.py','v2-direct/forensic-stages-v2/prepare_ram_v2.py','v2-direct/forensic-stages-v2/stages.py']
historic=Path('/workspace/scratch/indoor-runtime/docs/research/generic-native-warm-binding/actual-draft.json')
metadata=json.loads(historic.read_bytes())['admission_plan'];original=Path(metadata['source_directory'])
files=[HERE/n for n in own]+[BASE/n for n in canonical]+[historic]+[original/n for n in metadata['source_files_sha256']]
files+=list((HERE/'results/actual-dual-APK-build-v1').glob('*.json'))
pins={str(p):item(p)for p in sorted(set(files))}
manifest=HERE/'fresh-guest-source-pins.json';manifest.write_text(json.dumps(pins,indent=2,sort_keys=True)+'\n')
python=Path(sys.executable).resolve();pins[str(manifest)]=item(manifest);pins[str(python)]=item(python)
plan={'schema':'walkthu-current-dual-guest-binder-controls/v2','JSON_is_execution_authorization':False,'argv':[str(python),'-B','-m','unittest','discover','-s',str(HERE),'-p','test_fresh_guest.py','-v'],'pins':pins,'controls':15,'limits':{'whole_seconds':45,'work_seconds':40,'cpu':[0],'own_bytes':256*1024**2,'other_bytes':int(4.5*1024**3),'unallocated_shared_floor_bytes':1024**3,'strict_shared_bytes':15*1024**3},'scope':'Actual build metadata/read-only3.35MB APK plus NEW small source generation; no SDK/AVD bodies, mount/copy/emulator/compiler or Android execution.'}
path=HERE/'fresh-guest-controls-plan.json';path.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'plan_sha256':item(path)['sha256'],'pins':len(pins),'controls':15}))
