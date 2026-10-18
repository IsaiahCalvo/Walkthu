"""Materialize two new leaves with read-only dependency aliases; never run Node."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys

HERE = Path(__file__).resolve().parent
SOURCE = HERE.parents[2]
DONOR = Path('/tmp/walkthu-browser-gauge-actual-viewer-v8')
RELATIVE = Path('apps/web/src/components/viewer/indoor-tracking/browser-gauge')
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')


def pin(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return {'path': str(path), 'absolute': True, 'sha256': digest.hexdigest(), 'bytes': path.stat().st_size}


root = Path(sys.argv[1])
if not root.is_absolute() or root.exists():
    raise ValueError('new-absolute-evidence-root-required')
root.mkdir()
app = root / 'input'
gauge = app / RELATIVE
gauge.mkdir(parents=True)
for name in ('runtime.mjs', 'runtime.test.mjs'):
    shutil.copyfile((DONOR if name == 'runtime.mjs' else SOURCE) / RELATIVE / name, gauge / name)
for name in ('kernel', 'protocol.mjs', 'processing-id.mjs', 'license-notices.mjs'):
    (gauge / name).symlink_to(DONOR / RELATIVE / name)
(app / 'experiments').symlink_to(DONOR / 'experiments')
paths = {HERE / 'prepare-red-check.py', HERE / 'run-red-check.py', HERE / 'memory_accounting.py', NODE, Path(sys.executable).resolve()}
paths.update(SOURCE / RELATIVE / name for name in ('runtime.mjs', 'runtime.test.mjs'))
paths.add(DONOR / RELATIVE / 'runtime.mjs')
paths.update(gauge / name for name in ('runtime.mjs', 'runtime.test.mjs'))
paths.update(path for path in (DONOR / RELATIVE / 'kernel').rglob('*') if path.is_file())
paths.update(DONOR / RELATIVE / name for name in ('protocol.mjs', 'processing-id.mjs', 'license-notices.mjs'))
manifest = json.loads((DONOR / RELATIVE / 'kernel/sources.json').read_text())
paths.update(DONOR / row['repositoryPath'] for row in manifest['rows'] if row['storage'] == 'repository-vendor')
plan = {'schema': 'browser-gauge-authored-runtime-controls-v1', 'wholeSeconds': 60, 'workSeconds': 45,
        'ownRssBytes': 512 * 1024**2, 'otherReservationBytes': 512 * 1024**2,
        'outputBytes': 262144, 'cpu': [1], 'realDataRead': False, 'memoryFloorBytes': 1024**3,
        'expectedTests': 22, 'memoryAccounting': 'anon+shmem+kernel+file_dirty+file_writeback+unevictable/v1',
        'applicationRoot': str(app), 'pins': [pin(path) for path in sorted(paths)],
        'aliases': [{'path': str(gauge / name), 'target': str(DONOR / RELATIVE / name)}
                    for name in ('kernel', 'protocol.mjs', 'processing-id.mjs', 'license-notices.mjs')] +
                   [{'path': str(app / 'experiments'), 'target': str(DONOR / 'experiments')}],
        'dependencyScope': 'complete derived geometry graph and selected external vendor bodies; no installed dependencies',
        'status': 'FROZEN-UNRUN-needs-root-runtime-admission', 'testNamePattern': '^real LOST retires', 'expectedCoreResult': 'failure-at-real-loss-retirement-assertion-not-setup'}
plan_file = root / 'plan.json'
plan_file.write_text(json.dumps(plan, indent=2) + '\n')
print(json.dumps({'planPath': str(plan_file), 'planSha256': pin(plan_file)['sha256'],
                  'pinCount': len(paths), 'inputRoot': str(app), 'expectedTests': plan['expectedTests']}))
