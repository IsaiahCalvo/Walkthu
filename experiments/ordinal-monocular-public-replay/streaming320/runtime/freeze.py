# SPDX-License-Identifier: MIT
"""Freeze source + reused tool/data/evidence metadata only; no PNG/CV/numerical imports."""
import hashlib
import json
from pathlib import Path

H = Path(__file__).resolve().parents[1]
R = H / 'runtime'
FRONT = H.parent / 'resolution320'
ROOT = Path('/workspace/scratch/indoor-runtime')
pins = {}

def sha(body):
    return hashlib.sha256(body).hexdigest()

def pin(path):
    path = Path(path)
    body = path.read_bytes()
    pins[str(path)] = {'realpath': str(path.resolve()), 'bytes': len(body), 'sha256': sha(body)}

base_raw = (H / 'plan.json').read_bytes()
assert sha(base_raw) == '723054167c6538897b04dcfa767e5cdc18c4326797c21d8c641cfae517782aa0'
base = json.loads(base_raw)
controls = json.loads((H / 'checks/plan.json').read_text())
assert controls['actual_controls_expected'] == 12
# Pinned existing authored evidence/tool/source set; copied metadata, not body hashing here.
for path, item in controls['inputs'].items():
    source = Path(path)
    assert source.stat().st_size == item['bytes'] and str(source.resolve()) == item['realpath']
    pins[path] = item
for item in base['source_inputs']:
    pin(item['path'])
    assert pins[item['path']]['sha256'] == item['sha256']
for path, item in base['cached_runtime_input_metadata'].items():
    source = Path(path)
    assert source.stat().st_size == item['bytes'] and str(source.resolve()) == item['realpath']
    pins[path] = item
for item in list(base['tools'].values()) + base['frames'] + [base['camera_csv'], base['calibration']]:
    source = Path(item['path'])
    assert source.stat().st_size == item['bytes'] and str(source.resolve()) == item['realpath']
    pins[str(source)] = {key: item[key] for key in ['realpath', 'bytes', 'sha256']}
for path in [H / 'plan.json', H / 'checks/plan.json']:
    pin(path)
for name in ['receipt.json', 'actual-counts.json', 'tool-observation.json', 'caller-result.json', 'post-write-observation.json', 'validated-prerequisites.json']:
    pin(H / 'checks/results/actual-v1' / name)
front_inventory = json.loads((FRONT / 'runtime/results/actual-v1/external-inventory.json').read_text())
items = {Path(item['path']).name: item for item in front_inventory['files']
         if '/fa734045-2734-46f2-ac09-8b70d35d727b/' in item['path']}
baseline = {'schema': 'provided320-completed-frontend185-input-seals/v1', 'summary': items['summary.json'],
            'raw': {name: items[name + '.jsonl'] for name in ['empty', 'frozen', 'prefix', 'nominal']}}
for item in [baseline['summary']] + list(baseline['raw'].values()):
    source = Path(item['path'])
    assert source.stat().st_size == item['bytes']
    pins[str(source)] = {'realpath': str(source.resolve()), 'bytes': item['bytes'], 'sha256': item['sha256']}
(R / 'baseline-input-seals.json').write_text(json.dumps(baseline, indent=2, sort_keys=True) + '\n')
for path in sorted(R.iterdir()):
    if path.is_file() and path.name != 'plan.json':
        pin(path)
runner = ROOT / 'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for path in [runner, runner.parent / 'verification.py']:
    pin(path)
python = base['python']
plan = {'schema': 'provided-streaming320-real185-owned-plan/v1',
        'receipt_schema': 'provided-streaming320-real185-owned-runtime/v1',
        'status': 'source-prepared-runtime-held', 'root_execution_lease': None,
        'cpu': 3, 'whole_cap_s': 180, 'work_cap_s': 150,
        'owned_rss_bytes': 805306368, 'physical_estimate_bytes': 1073741824,
        'output_cap_bytes': 16777216, 'module_root': str(H), 'build_config_fields': [],
        'transactions': 185, 'fixed_cases': base['cases'], 'base_plan_sha256': sha(base_raw),
        'runtime_scope': 'real provided-image current frontend + genuine streaming bootstrap/PnP/map; arbitrary camera gauge only',
        'actual_binding12_plan_sha256': '29524e0ba57a213972be914952f93a7836281fcb894e0b117f1f9e139aaa5d09',
        'pose_GT_or_hardware_input': False, 'new_NumPy_OpenCV_reference_executed': False,
        'provided_PNG_decode_OpenCV_remap_and_pure_JS_geometry_if_source_admitted': True,
        'same_raw_pixel_and_feature_comparison_with_prior_frontend185_required': True,
        'actual_bootstrap_solver_call_counter_or_per_frame_timing_available': False,
        'complete_OS_stdlib_DSO_attestation': None,
        'anticipated_minor_reserve_bytes': 3489660928,
        'commands': [
            {'label': 'entrySyntax7', 'cap_s': 15, 'argv': [python, '-B', str(R / 'syntax.py'), '{OUT}']},
            {'label': 'prerequisites12', 'cap_s': 15, 'argv': [python, '-B', str(R / 'commands.py'), 'admission', '{OUT}']},
            {'label': 'streaming185', 'cap_s': 105, 'argv': [python, '-B', str(R / 'commands.py'), 'replay', '{OUT}']},
            {'label': 'actual185counts', 'cap_s': 10, 'argv': [python, '-B', str(R / 'commands.py'), 'denominators', '{OUT}']}],
        'inputs': dict(sorted(pins.items()))}
body = (json.dumps(plan, indent=2, sort_keys=True) + '\n').encode()
(R / 'plan.json').write_bytes(body)
print(json.dumps({'runtime_plan_sha256': sha(body), 'pins': len(pins), 'transactions': 185,
                  'real_image_or_numeric_runtime_executed': False, 'runtime_GO': None}))
