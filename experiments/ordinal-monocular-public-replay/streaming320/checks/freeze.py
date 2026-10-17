# SPDX-License-Identifier: MIT
"""Freeze pure controls and existing evidence metadata only; no binary/image body reads."""
import hashlib
import json
from pathlib import Path

H = Path(__file__).resolve().parents[1]
C = H / 'checks'
ROOT = Path('/workspace/scratch/indoor-runtime')
pins = {}

def pin(path):
    path = Path(path)
    body = path.read_bytes()
    pins[str(path)] = {'realpath': str(path.resolve()), 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}

base = json.loads((H / 'plan.json').read_text())
for item in base['source_inputs']:
    pin(item['path'])
    assert pins[item['path']]['sha256'] == item['sha256']
for path in [H / 'plan.json', H.parent / 'v2/runtime/commands.py']:
    pin(path)
# Original exact evidence verifier reads these sealed metadata/authored reference files, not public pixels.
p34 = json.loads((H / 'prerequisites/current34/plan.json').read_text())
needed = set(p34['prerequisites'].values()) | set(p34['comparison_seals'])
for path in needed:
    item = p34['pins'][path]
    source = Path(path)
    assert source.stat().st_size == item['bytes'] and str(source.resolve()) == item['realpath']
    pins[path] = item
reference = json.loads((H / 'prerequisites/independent11/completed-proof.json').read_text())
for item in reference['files'].values():
    path = Path(item['path'])
    assert path.stat().st_size == item['bytes'] and str(path.resolve()) == item.get('realpath', str(path.resolve()))
    pins[str(path)] = {'realpath': str(path.resolve()), 'bytes': item['bytes'], 'sha256': item['sha256']}
for name in ['node', 'python']:
    item = base['tools'][name]
    source = Path(item['path'])
    assert source.stat().st_size == item['bytes'] and str(source.resolve()) == item['realpath']
    pins[str(source)] = {key: item[key] for key in ['realpath', 'bytes', 'sha256']}
for path in sorted(C.iterdir()):
    if path.is_file() and path.name != 'plan.json':
        pin(path)
runner = ROOT / 'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
for path in [runner, runner.parent / 'verification.py']:
    pin(path)
python = base['python']
plan = {'schema': 'provided-public320-streaming-binding12-plan/v1',
        'receipt_schema': 'provided-public320-streaming-binding12-owned/v1',
        'status': 'source-only-awaiting-root-GO', 'root_execution_lease': None,
        'cpu': 3, 'whole_cap_s': 120, 'work_cap_s': 100,
        'owned_rss_bytes': 536870912, 'physical_estimate_bytes': 536870912,
        'output_cap_bytes': 8388608, 'module_root': str(H), 'build_config_fields': [],
        'actual_controls_expected': 12, 'authored_empty_backend_lifecycle_executed_if_released': True,
        'provided_images_GT_NumPy_OpenCV_or_positive_solver_executed': False,
        'anticipated_minor_reserve_bytes': 3489660928,
        'complete_OS_stdlib_DSO_attestation': None,
        'commands': [
            {'label': 'existingEvidence', 'cap_s': 25, 'argv': [python, '-B', str(C / 'command.py'), 'evidence', '{OUT}']},
            {'label': 'binding12', 'cap_s': 30, 'argv': [python, '-B', str(C / 'command.py'), 'tests']},
            {'label': 'actual12counts', 'cap_s': 10, 'argv': [python, '-B', str(C / 'command.py'), 'counts', '{OUT}']}],
        'inputs': dict(sorted(pins.items()))}
body = (json.dumps(plan, indent=2, sort_keys=True) + '\n').encode()
(C / 'plan.json').write_bytes(body)
print(json.dumps({'controls_plan_sha256': hashlib.sha256(body).hexdigest(), 'pins': len(pins),
                  'controls_UNRUN': 12, 'images_or_numerics_executed': False}))
