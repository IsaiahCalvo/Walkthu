# SPDX-License-Identifier: MIT
"""New binding12 and prior completed-evidence joins only; no image or solver action."""
import hashlib
import json
import os
from pathlib import Path
import re
import sys

H = Path(__file__).resolve().parents[1]
NODE = '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node'
mode = sys.argv[1]
if mode == 'evidence':
    sys.path.insert(0, str(H))
    from admission import qualify
    result = qualify()
    out = Path(sys.argv[2]) / 'validated-prerequisites.json'
    body = (json.dumps(result, indent=2, sort_keys=True) + '\n').encode()
    with out.open('xb') as stream:
        stream.write(body)
        stream.flush()
        os.fsync(stream.fileno())
    print(json.dumps({'existing_evidence_joined': True, 'new_reference_or_solver_executed': False,
                      'sha256': hashlib.sha256(body).hexdigest()}), flush=True)
    raise SystemExit(0)
if mode == 'tests':
    remove = {'NODE_OPTIONS', 'NODE_PATH', 'NODE_REPL_EXTERNAL_MODULE', 'PYTHONPATH', 'PYTHONHOME', 'LD_PRELOAD', 'LD_AUDIT'}
    env = {key: value for key, value in os.environ.items() if key not in remove}
    env.update(NODE_DISABLE_COMPILE_CACHE='1', NODE_COMPILE_CACHE=env['TMPDIR'] + '/node-cache',
               PYTHONDONTWRITEBYTECODE='1', PYTHONPYCACHEPREFIX=env['TMPDIR'] + '/python-cache')
    os.execve(NODE, [NODE, '--max-old-space-size=128', '--test', '--test-concurrency=1',
                    '--test-reporter=tap', str(H / 'adapter.test.mjs'), str(H / 'binding.test.mjs')], env)
if mode != 'counts':
    raise ValueError('fixed-source-binding-action')
out = Path(sys.argv[2])
text = (out / 'binding12.stdout').read_text()
counts = {key: int(re.findall(r'^# ' + key + r' (\d+)\s*$', text, re.M)[-1])
          for key in ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo']}
assert counts == {'tests': 12, 'pass': 12, 'fail': 0, 'cancelled': 0, 'skipped': 0, 'todo': 0}
assert len(re.findall(r'^ok \d+ - ', text, re.M)) == 12
value = {'schema': 'provided-public320-streaming-binding12-counts/v1', 'counts': counts,
         'public_images_GT_or_positive_pose_solver_executed': False,
         'real_empty_streaming_lifecycle_and_prefix_executed': True,
         'old_numerical_controls_or_independent_reference_rerun': False}
body = (json.dumps(value, indent=2, sort_keys=True) + '\n').encode()
with (out / 'actual-counts.json').open('xb') as stream:
    stream.write(body)
    stream.flush()
    os.fsync(stream.fileno())
print(json.dumps({'actual12_counted': True, 'sha256': hashlib.sha256(body).hexdigest()}), flush=True)
