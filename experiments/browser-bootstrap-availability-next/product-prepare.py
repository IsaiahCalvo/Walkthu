"""Freeze exact original product source and sealed inputs; no numerical import."""
import hashlib
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
OWN = HERE.parent.parent
ROOT = Path('/workspace/scratch/indoor-runtime')
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OLD = Path('/dev/shm/walkthu-bootstrap-availability-actual-a')
# Declarations only: a test can legitimately contain a regex matching "from".
# Semicolons and quote boundaries prevent scanning unrelated statement bodies.
IMPORT = re.compile(r"^\s*(?:import|export)\s+(?:[^;'\"]*?\bfrom\s*)?['\"]([^'\"]+)['\"]", re.MULTILINE)


def pin(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return {'path': str(path), 'realpath': str(path.resolve()), 'bytes': path.stat().st_size, 'sha256': digest.hexdigest()}


target = Path(sys.argv[1])
if not target.is_absolute() or target.exists():
    raise ValueError('fresh-absolute-freeze-required')
target.mkdir()
closure = target / 'closure'
closure.mkdir()
original_pnp = ROOT / 'experiments/ordinal-monocular-tracking-v2/pnp.mjs'
canonical_pnp = ROOT / 'experiments/ordinal-monocular-segmented-replay/canonical-backend/ordinal-monocular-tracking-v2/pnp.mjs'
product_pnp = OWN / 'experiments/ordinal-monocular-tracking-v2/pnp.mjs'
new_test = OWN / 'experiments/ordinal-monocular-tracking-v2/refinement.test.mjs'
manager = ROOT / 'experiments/ordinal-monocular-segmented-replay/public-manager.mjs'
tests = [ROOT / 'experiments/ordinal-monocular-tracking-v2/tracking.test.mjs', ROOT / 'experiments/ordinal-monocular-tracking-v2/refinement.test.mjs']
overrides = {original_pnp: product_pnp, canonical_pnp: product_pnp, tests[1]: new_test}
queue = [manager, *tests]
seen, mapping, paths = set(), [], {Path(sys.executable).resolve(), NODE}
while queue:
    logical = queue.pop()
    if logical in seen:
        continue
    seen.add(logical)
    source = overrides.get(logical, logical)
    body = source.read_bytes()
    destination = closure / logical.relative_to(ROOT)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(body)
    paths.update([source, destination])
    mapping.append({'logicalPath': str(logical), 'selectedSource': pin(source), 'copy': pin(destination),
                    'numericalChange': logical in (original_pnp, canonical_pnp)})
    for specifier in IMPORT.findall(body.decode()):
        if specifier.startswith('.'):
            child = (logical.parent / specifier).resolve()
            child.relative_to(ROOT)
            queue.append(child)
        elif not specifier.startswith('node:'):
            raise ValueError('unclosed-import:' + specifier)
    for sibling in source.parent.iterdir():
        if sibling.is_file() and ('LICENSE' in sibling.name or 'NOTICE' in sibling.name):
            paths.add(sibling)
            notice = destination.parent / sibling.name
            notice.write_bytes(sibling.read_bytes())
            paths.add(notice)
old_plan = json.loads((manager.parent / 'plan.json').read_text())
cases = [{**old_plan['journals'][name], 'name': name, 'count': count}
         for name, count in [('nominal', 601), ('prefix', 301), ('empty', 1), ('frozen', 2)]]
for row in cases:
    paths.add(Path(row['path']))
paths.update([manager.parent / 'plan.json', Path(old_plan['original_plan']['path']), Path(old_plan['input_adapter_path']), manager.parent / 'compare.mjs'])
# Input adapter uses static imports too; close and pin its source graph read-only.
queue = [Path(old_plan['input_adapter_path']), manager.parent / 'compare.mjs']
visited = set()
while queue:
    path = queue.pop().resolve()
    if path in visited:
        continue
    visited.add(path)
    paths.add(path)
    for specifier in IMPORT.findall(path.read_text()):
        if specifier.startswith('.'):
            queue.append((path.parent / specifier).resolve())
        elif not specifier.startswith('node:'):
            raise ValueError('input-unclosed-import:' + specifier)
for name in ('cohorts.jsonl', 'cohort-seal.json', 'candidate-results.json', 'candidate-seal.json'):
    paths.add(OLD / name)
for name in ('product-prepare.py', 'product-run.py', 'product-cohort.mjs', 'product-replay.mjs', 'memory_accounting.py'):
    paths.add(HERE / name)
plan = {'schema': 'walkthu-ransac-initialized-product-qualification/v1', 'released': False,
        'node': str(NODE), 'sourceRoot': str(HERE), 'closureRoot': str(closure),
        'manager': str(closure / manager.relative_to(ROOT)), 'pnp': str(closure / original_pnp.relative_to(ROOT)),
        'tests': [str(closure / path.relative_to(ROOT)) for path in tests],
        'inputAdapter': old_plan['input_adapter_path'], 'normalizer': str(manager.parent / 'compare.mjs'),
        'publicPlan': old_plan['original_plan'], 'cases': cases, 'sealedDiagnostic': str(OLD),
        'numericalChanges': True, 'numericalScope': ['original fixed-map PnP v3: RANSAC-initialized unchanged nonlinear refinement'],
        'sourceMapping': mapping, 'pins': [pin(path) for path in sorted(paths)],
        'cpu': [2], 'wholeSeconds': 300, 'workSeconds': 270,
        'stageSeconds': {'controls': 50, 'cohort': 15, 'replay': 205},
        'ownRssBytes': 512 * 1024**2, 'ownReservationBytes': 768 * 1024**2,
        'otherReservationBytes': 3 * 1024**3, 'memoryFloorBytes': 1024**3, 'outputBytes': 4 * 1024**2,
        'forecastBasis': 'Previous exact905 observer/baseline replay46.801s; this method may continue real PnP where old method lost. Replay205s is bounded forecast, not success. Existing authored controls previously completed in seconds.',
        'truthAccess': False, 'customerInputs': False, 'providerAuthority': False,
        'sourceLimits': 'Exact selected JS import closure and Node executable; OS/stdlib runtime DSOs outside scope.'}
(target / 'plan.json').write_text(json.dumps(plan, indent=2) + '\n')
print(json.dumps({'planSha256': pin(target / 'plan.json')['sha256'], 'pins': len(paths), 'modules': len(mapping), 'sourceOnly': True, 'plan': str(target / 'plan.json')}))
