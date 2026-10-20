# SPDX-License-Identifier: MIT
"""Materialize a pinned, private old runtime; never alter the app checkout."""
import hashlib
import json
import pathlib
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parents[2]
base = 'cc50ed37fbbd2d00d8c0f7205d1da96a12603309'
candidate = 'a148f9fdde0d6e705a546faab4c039c718ac40fe'
output = pathlib.Path(sys.argv[1]).resolve()
assert output != root and root not in output.parents
output.mkdir(mode=0o700)
gauge = 'apps/web/src/components/viewer/indoor-tracking/browser-gauge/'
files = subprocess.check_output(['git', 'ls-tree', '-r', '--name-only', base, gauge], cwd=root).decode().splitlines()
files = [p for p in files if p.endswith('.mjs') and ('/kernel/' in p or p[len(gauge):] in ['runtime.mjs', 'protocol.mjs', 'processing-id.mjs'])]
files += ['experiments/ordinal-monocular-vo/vendor/jsfeat-linalg.cjs', 'experiments/visual-features/vendor/jsfeat-selected.cjs']
files += ['docs/research/browser-gauge-actual-viewer/harness-v10/input-ledger.cjs', 'experiments/browser-ledger-causal-replay/replay.mjs']
pins = []
for name in files:
    body = subprocess.check_output(['git', 'show', f'{base}:{name}'], cwd=root)
    target = output / 'baseline' / name
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
    pins.append({'role': 'baseline', 'path': str(target), 'sha256': hashlib.sha256(body).hexdigest()})
    current = root / name
    expected = subprocess.check_output(['git', 'show', f'{candidate}:{name}'], cwd=root)
    assert current.read_bytes() == expected, f'candidate bytes differ: {name}'
    pins.append({'role': 'candidate', 'path': str(current), 'sha256': hashlib.sha256(expected).hexdigest()})
for name in ['prepare.py', 'replay.mjs', 'replay.test.mjs']:
    target = pathlib.Path(__file__).parent / name
    pins.append({'role': 'harness', 'path': str(target), 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()})
manifest = {'schema': 'walkthu-browser-runtime-candidate-source-pins/v1', 'baselineCommit': base, 'candidateCommit': candidate,
            'baselineRoot': str(output / 'baseline'), 'candidateRoot': str(root), 'pins': pins}
body = (json.dumps(manifest, indent=2) + '\n').encode()
(output / 'source-pins.json').write_bytes(body)
print(json.dumps({'pins': len(pins), 'manifestSha256': hashlib.sha256(body).hexdigest()}))
