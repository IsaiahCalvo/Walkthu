"""MIT. Prospective frontend runtime freeze, existing metadata only; no PNG/CV import."""
import hashlib
import json
import pathlib

H = pathlib.Path(__file__).resolve().parents[1]
R = H / 'runtime'
C = H / 'controls/results/actual-v1'
ROOT = pathlib.Path('/workspace/scratch/indoor-runtime')
pins = {}

def sha(body):
    return hashlib.sha256(body).hexdigest()

def pin(path):
    path = pathlib.Path(path)
    body = path.read_bytes()
    pins[str(path)] = {'realpath': str(path.resolve()), 'bytes': len(body), 'sha256': sha(body)}

base_raw = (H / 'plan.json').read_bytes()
assert sha(base_raw) == '5bfcf55a59ef46528245c81dd2061cbefef4c9c5668b20e78e017f01deed6826'
base = json.loads(base_raw)
for item in base['source_inputs']:
    pin(item['path'])
    assert pins[item['path']]['sha256'] == item['sha256']
for path, item in base['cached_runtime_input_metadata'].items():
    path_obj = pathlib.Path(path)
    assert path_obj.stat().st_size == item['bytes'] and str(path_obj.resolve()) == item['realpath']
    pins[path] = item
for item in list(base['tools'].values()) + base['frames'] + [base['camera_csv'], base['calibration']]:
    path = pathlib.Path(item['path'])
    assert path.stat().st_size == item['bytes'] and str(path.resolve()) == item['realpath']
    pins[str(path)] = {key: item[key] for key in ['realpath', 'bytes', 'sha256']}
for path in [H / 'plan.json', H / 'controls/plan.json']:
    pin(path)
for name in ['actual-counts.json', 'receipt.json', 'post-write-observation.json', 'tool-observation.json', 'caller-result.json']:
    pin(C / name)
for path in sorted(R.iterdir()):
    if path.is_file() and path.name != 'plan.json':
        pin(path)
runner = ROOT / 'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for path in [runner, runner.parent / 'verification.py']:
    pin(path)
python = base['python']
plan = {
    'schema': 'ordinal-public320-current-frontend185-owned-plan/v1',
    'receipt_schema': 'ordinal-public320-current-frontend185-owned-runtime/v1',
    'status': 'source-prepared-awaiting-root-lease', 'root_execution_lease': None,
    'cpu': 3, 'whole_cap_s': 180, 'work_cap_s': 150,
    'owned_rss_bytes': 805306368, 'physical_estimate_bytes': 1073741824,
    'output_cap_bytes': 16777216, 'module_root': str(H), 'build_config_fields': [],
    'transactions': 185, 'fixed_cases': base['cases'],
    'base_plan_sha256': sha(base_raw), 'streaming_backend_admission': None,
    'runtime_scope': 'current unchanged tracker/adapter plus public320 derived port and DS remap; no bootstrap/PnP/pose',
    'provided_image_decode_and_OpenCV_NumPy_execute_only_under_future_lease': True,
    'complete_OS_stdlib_DSO_attestation': None,
    'anticipated_minor_reserve_bytes': 3489660928,
    'commands': [
        {'label': 'entrySyntax6', 'cap_s': 15, 'argv': [python, '-B', str(R / 'syntax.py'), '{OUT}']},
        {'label': 'prerequisites18', 'cap_s': 15, 'argv': [python, '-B', str(R / 'commands.py'), 'admission', '{OUT}']},
        {'label': 'frontend185', 'cap_s': 105, 'argv': [python, '-B', str(R / 'commands.py'), 'replay', '{OUT}']},
        {'label': 'actual185counts', 'cap_s': 10, 'argv': [python, '-B', str(R / 'commands.py'), 'denominators', '{OUT}']}
    ],
    'inputs': dict(sorted(pins.items()))}
body = (json.dumps(plan, indent=2, sort_keys=True) + '\n').encode()
(R / 'plan.json').write_bytes(body)
print(json.dumps({'runtime_plan_sha256': sha(body), 'pins': len(pins), 'transactions': 185,
                  'provided_images_or_numerics_executed': False, 'runtime_lease': None}))
