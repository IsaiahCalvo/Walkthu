"""Source-only import derivation and exact-input freeze. Never import an estimator."""
import hashlib
import json
from pathlib import Path
import re
import shutil
import sys

HERE = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/indoor-runtime')
MANAGER = ROOT / 'experiments/ordinal-monocular-segmented-replay/public-manager.mjs'
BASE = MANAGER.parent / 'canonical-backend'
BOOTSTRAP = BASE / 'ordinal-monocular-streaming-bootstrap/bootstrap.mjs'
TRACKER = BASE / 'ordinal-monocular-streaming-tracking/tracker.mjs'
PNP = BASE / 'ordinal-monocular-tracking-v2/pnp.mjs'
NODE = Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
PYTHON = Path('/workspace/scratch/rgbd-odometry-venv/bin/python')
EXPECTED_PNP = '91dd3d59ccf5c38b8747d5638630cc72d26ac3e0b6416c767c3d8bd604492b53'
IMPORT = re.compile(r"(?:from\s*|import\s*)['\"]([^'\"]+)['\"]")


def pin(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return {'path': str(path), 'realpath': str(path.resolve()), 'bytes': path.stat().st_size, 'sha256': digest.hexdigest()}


def imported(path, specifier):
    if specifier.startswith('.'):
        return (path.parent / specifier).resolve()
    if specifier.startswith('file:'):
        from urllib.parse import unquote, urlparse
        return Path(unquote(urlparse(specifier).path))
    return None


def rewrite(path, overrides=None):
    body = path.read_text()
    replacements = []
    for specifier in IMPORT.findall(body):
        target = imported(path, specifier)
        if target is None:
            continue
        after = (overrides or {}).get(target, target).as_uri()
        before = "'" + specifier + "'"
        if body.count(before) != 1:
            raise ValueError('one-exact-import-literal')
        body = body.replace(before, "'" + after + "'")
        replacements.append((before, "'" + after + "'"))
    return body, replacements


target = Path(sys.argv[1])
if not target.is_absolute() or target.exists():
    raise ValueError('fresh-absolute-external-root')
target.mkdir()
derived = target / 'derived'
derived.mkdir()
if pin(PNP)['sha256'] != EXPECTED_PNP:
    raise ValueError('same-H9-numerical-pnp-body-required')
observed_pnp, observed_tracker, observed_manager = [derived / name for name in ('pnp.mjs', 'tracker.mjs', 'manager.mjs')]
candidate = derived / 'candidate-pnp.mjs'
observer_import = "import {recordSupport} from '" + (HERE / 'observer.mjs').as_uri() + "';\n"
body, pnp_imports = rewrite(PNP)
initial = '  checks.initialInliers=best?.indices.length ?? 0;\n'
initial_hook = "  recordSupport('initial',best?.indices.length??0,pairs.length,best?.pose??null,best?.indices??null);\n"
refit = "  if(!best || best.indices.length<PNP_POLICY.minInliers || best.indices.length/pairs.length<PNP_POLICY.minInlierRatio) return reject('pnp-refit-support');\n"
refit_hook = "  recordSupport('refit',best?.indices.length??0,pairs.length,best?.pose??null,best?.indices??null);\n"
if body.count(initial) != 1 or body.count(refit) != 1:
    raise ValueError('exact-two-observation-seams')
observed = observer_import + body.replace(initial, initial + initial_hook).replace(refit, refit_hook + refit)
observed_pnp.write_text(observed)
start = observed.index('  // Refit only actual inliers, then score every original match again.\n')
end = observed.index('  const refined=refine(best.pose,', start)
removed = observed[start:end]
candidate.write_text(observed[:start] + '  // EXPERIMENT ONLY: refine the already-qualified RANSAC initialization.\n' + observed[end:])
tracker_body, tracker_imports = rewrite(TRACKER, {BOOTSTRAP: HERE / 'observer.mjs', PNP: HERE / 'pnp-proxy.mjs'})
observed_tracker.write_text(tracker_body)
manager_body, manager_imports = rewrite(MANAGER, {TRACKER: observed_tracker})
observed_manager.write_text(manager_body)
# Prove that observation hooks and explicit import aliases are the only baseline changes.
restored = observed.removeprefix(observer_import).replace(initial_hook, '').replace(refit_hook, '')
for before, after in reversed(pnp_imports):
    restored = restored.replace(after, before)
if restored != PNP.read_text():
    raise ValueError('observer-exact-inverse')
derivation = {'schema': 'walkthu-pnp-observer-and-distinct-candidate-derivation/v1',
              'originalPnP': pin(PNP), 'observedPnP': pin(observed_pnp), 'candidatePnP': pin(candidate),
              'observerBaselineExactInverse': True, 'baselineNumericalChanges': False,
              'candidateChange': 'replace full-inlier DLT reinitialization with original refine starting from valid RANSAC best',
              'candidateRemovedBlockSha256': hashlib.sha256(removed.encode()).hexdigest(),
              'importReplacements': {'pnp': pnp_imports, 'tracker': tracker_imports, 'manager': manager_imports}}
(target / 'derivation.json').write_text(json.dumps(derivation, indent=2) + '\n')
old = json.loads((MANAGER.parent / 'plan.json').read_text())
cases = [{**old['journals'][name], 'name': name, 'count': count}
         for name, count in [('nominal', 601), ('prefix', 301), ('empty', 1), ('frozen', 2)]]
paths = {HERE / name for name in ('prepare.py', 'observer.mjs', 'pnp-proxy.mjs', 'replay.mjs', 'candidate.mjs', 'controls.mjs', 'reference.py', 'run.py', 'memory_accounting.py')}
paths.update({NODE, PYTHON, PYTHON.resolve(), Path(sys.executable).resolve(), observed_pnp, candidate, observed_tracker, observed_manager,
              PYTHON.parent.parent / 'pyvenv.cfg',
              MANAGER.parent / 'plan.json', ROOT / 'experiments/monocular-odometry/odometry.py'})
queue = [MANAGER, TRACKER, BOOTSTRAP, PNP, Path(old['input_adapter_path']), MANAGER.parent / 'compare.mjs',
         ROOT / 'experiments/ordinal-monocular-tracking-v2/fixtures.mjs']
visited = set()
while queue:
    path = queue.pop().resolve()
    if path in visited:
        continue
    visited.add(path)
    paths.add(path)
    for sibling in path.parent.iterdir():
        if sibling.is_file() and ('LICENSE' in sibling.name or 'NOTICE' in sibling.name):
            paths.add(sibling)
    for specifier in IMPORT.findall(path.read_text()):
        child = imported(path, specifier)
        if child is not None:
            queue.append(child)
paths.update(Path(c['path']) for c in cases)
paths.add(Path(old['original_plan']['path']))
site = PYTHON.parent.parent / 'lib/python3.12/site-packages'
paths.update(site.glob('*.pth'))
for package in ('cv2', 'numpy', 'numpy.libs', 'opencv_python_headless.libs'):
    root = site / package
    if not root.exists():
        raise ValueError('cached-reference-package-absent:' + package)
    for path in root.rglob('*'):
        if path.is_file() and (path.suffix in ('.py', '.so', '.json') or '.so.' in path.name or 'LICENSE' in path.name):
            paths.add(path)
for package in ('numpy-2.2.6.dist-info', 'opencv_python_headless-4.12.0.88.dist-info'):
    root = site / package
    if not root.exists():
        raise ValueError('cached-reference-distribution-metadata-absent:' + package)
    for path in root.rglob('*'):
        if path.is_file() and ('LICENSE' in path.name or path.name in ('METADATA', 'WHEEL')):
            paths.add(path)
plan = {'schema': 'walkthu-fixed-public-pnp-availability-diagnostic/v1', 'released': False,
        'originalManager': str(MANAGER), 'observedManager': str(observed_manager), 'originalBootstrap': str(BOOTSTRAP),
        'originalPnP': str(PNP), 'observedPnP': str(observed_pnp), 'candidatePnP': str(candidate),
        'inputAdapter': old['input_adapter_path'], 'normalizer': str(MANAGER.parent / 'compare.mjs'),
        'authoredFixtures': str(ROOT / 'experiments/ordinal-monocular-tracking-v2/fixtures.mjs'),
        'publicPlan': old['original_plan'], 'cases': cases, 'node': str(NODE), 'python': str(PYTHON),
        'sourceRoot': str(HERE), 'derivedRoot': str(derived), 'pins': [pin(path) for path in sorted(paths)],
        'cpu': [2], 'wholeSeconds': 170, 'workSeconds': 135,
        'stageSeconds': {'controls': 30, 'replay': 70, 'candidate': 15, 'reference': 20},
        'ownRssBytes': 512 * 1024**2, 'ownReservationBytes': 768 * 1024**2, 'otherReservationBytes': 3 * 1024**3,
        'memoryFloorBytes': 1024**3, 'outputBytes': 4 * 1024**2,
        'sourceLimits': 'Complete selected JS import bodies and cv2/numpy package Python/DSO bodies; OS DSOs/stdlib runtime outside scope.',
        'forecastBasis': 'Prior exact1810 public transactions26.017s/159358976B observed; prior cached OpenCV10-case comparison8.717540s. New budgets are forecasts, not observations.',
        'truthAccess': False, 'customerInputs': False, 'providerAuthority': False}
(target / 'plan.json').write_text(json.dumps(plan, indent=2) + '\n')
print(json.dumps({'planSha256': pin(target / 'plan.json')['sha256'], 'pins': len(paths), 'sourceDerivedOnly': True,
                  'numericalExecution': False, 'cases': len(cases), 'plan': str(target / 'plan.json')}))
