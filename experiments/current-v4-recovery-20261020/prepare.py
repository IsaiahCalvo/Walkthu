# SPDX-License-Identifier: MIT
"""Freeze a current-source recovery closure and a fresh fixed-case plan."""
import hashlib
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
COMMIT = 'a148f9fdde0d6e705a546faab4c039c718ac40fe'
HERE = pathlib.Path(__file__).parent
sha = lambda body: hashlib.sha256(body).hexdigest()
ENTRY = 'experiments/ordinal-monocular-streaming-tracking/tracker.mjs'
OWNER = 'experiments/ordinal-monocular-map-recovery/owner.mjs'
MATCHER = 'experiments/visual-descriptor-recovery/matcher.mjs'
FRAME_OWNER = 'experiments/ordinal-monocular-streaming-bootstrap/frame-owner.mjs'
PROVIDED_MODEL_GUARDS = [
 ("m.protocol !== 'walkthu-declared-ordinal-camera-model/v1'", "m.protocol !== 'walkthu-provided-virtual-pinhole-model/v1'"),
 ("m.intrinsicsProvenance !== 'explicit-developer-intrinsics-not-measured'", "m.intrinsicsProvenance !== 'provided-ds-derived-virtual-camera-not-phone'"),
 ("m.distortion !== 'declared-zero-unmeasured'", "m.distortion !== 'rectified-projection-model-zero'")]
ADAPTER = 'experiments/ordinal-monocular-public-replay/streaming320/long601/adapter.mjs'
PRODUCER = 'experiments/ordinal-monocular-public-replay/streaming320/long601/producer.py'
NORMALIZER = 'experiments/ordinal-monocular-public-replay/streaming320/normalize.mjs'
EDIT_PAIRS = [
 ("import { matchBinaryDescriptors } from '../visual-descriptor-recovery/matcher.mjs';", "import { matchBinaryDescriptors, getLastDescriptorDiagnostics } from '../visual-descriptor-recovery/matcher.mjs';"),
 ('let lastSource = null, attempts = 0;', 'let lastSource = null, attempts = 0, descriptorDiagnostics = null;'),
 ('sourceCurrent: current, lastConsumedSource: lastSource, pose: null,', 'sourceCurrent: current, lastConsumedSource: lastSource, pose: null,\n    descriptorDiagnostics: current === null ? null : descriptorDiagnostics,'),
 ('let currentSource = null;', 'let currentSource = null; descriptorDiagnostics = null;'),
 ('const descriptors = extraction?.descriptors ?? [];', 'const descriptors = extraction?.descriptors ?? [];\n        descriptorDiagnostics = { inputFeatures: frame.features.length, descriptors: descriptors.length,\n          extractionState: extraction?.state ?? null, rejected: {}, matches: [], archiveDescriptorsPerView: archives.map(a => a.descriptors.length) };\n        for (const rejection of extraction?.rejected ?? []) descriptorDiagnostics.rejected[rejection.reason] =\n          (descriptorDiagnostics.rejected[rejection.reason] ?? 0) + 1;'),
 ('const candidates = matchBinaryDescriptors(a.descriptors, descriptors);', 'const candidates = matchBinaryDescriptors(a.descriptors, descriptors);\n            descriptorDiagnostics.matches.push(getLastDescriptorDiagnostics());')]

def git(name):
    body = subprocess.check_output(['git', 'show', COMMIT + ':' + name], cwd=ROOT)
    assert (ROOT / name).read_bytes() == body
    return body

def derive(output):
    output.mkdir(mode=0o700)
    files = {}
    def visit(name):
        if name in files:
            return
        body = git(name)
        files[name] = body
        if name.endswith(('.mjs', '.js', '.cjs')):
            for relative in re.findall(r'''(?:from\s*|import\s*)['"](\.[^'"]+)['"]''', body.decode()):
                target = (ROOT / name).parent.joinpath(relative).resolve()
                assert ROOT in target.parents
                visit(str(target.relative_to(ROOT)))
    for name in [ENTRY, ADAPTER, PRODUCER, NORMALIZER]:
        visit(name)
    notices = ['experiments/visual-descriptor-recovery/vendor-orb/JSFEAT-LICENSE',
               'experiments/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt',
               'experiments/visual-descriptor-recovery/vendor-orb/jsfeat_orb.js.txt',
               'experiments/visual-descriptor-recovery/vendor-orb/sources.json',
               'experiments/visual-features/vendor/JSFEAT-LICENSE',
               'experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt',
               'experiments/ordinal-monocular-vo/vendor/JSFEAT-LICENSE']
    for name in notices:
        files[name] = git(name)
    telemetry = git('experiments/ordinal-monocular-map-recovery/diagnostics/matcher-telemetry.txt')
    assert sha(files['experiments/ordinal-monocular-tracking-v2/pnp.mjs']) == '134e0016431dc6585bb05b417aff851f857ac379d54c6c9300d8f2a27249a22a'
    pins, derivation = [], []
    for name, body in files.items():
        for role in ['original', 'diagnostic']:
            text, edits, addition = body.decode(), [], ''
            if name == FRAME_OWNER:
                edits = PROVIDED_MODEL_GUARDS
            if role == 'diagnostic' and name == OWNER:
                edits = EDIT_PAIRS
            if role == 'diagnostic' and name == MATCHER:
                edits = [('export function matchBinaryDescriptors(leftInput, rightInput) {', 'function ordinaryMatch(leftInput, rightInput) {')]
                addition = telemetry.decode()
            for before, after in edits:
                assert text.count(before) == 1
                text = text.replace(before, after)
            text += addition
            inverse = text[:-len(addition)] if addition else text
            for before, after in reversed(edits):
                assert inverse.count(after) == 1
                inverse = inverse.replace(after, before)
            assert inverse.encode() == body
            target = output / role / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text)
            pins.append({'path': str(target), 'sha256': sha(text.encode())})
            derivation.append({'role': role, 'path': name, 'originalSha256': sha(body), 'derivedSha256': sha(text.encode()),
                               'edits': edits, 'appendBytes': len(addition.encode()), 'exactInverse': True})
    old_plan = ROOT / 'experiments/ordinal-monocular-map-recovery/diagnostics/plan.json'
    old = json.loads(old_plan.read_text())
    for source in HERE.iterdir():
        if source.is_file():
            pins.append({'path': str(source), 'sha256': sha(source.read_bytes())})
    manifest = {'schema': 'walkthu-current-v4-recovery-closure/v1', 'sourceCommit': COMMIT,
                'entry': ENTRY, 'adapter': ADAPTER, 'producer': PRODUCER, 'normalizer': NORMALIZER,
                'sourceRoot': str(ROOT), 'bundleRoot': str(output), 'pins': pins, 'derivation': derivation,
                'notices': notices, 'numericalChanges': False,
                'inputAdmissionAdaptation': {'scope': 'provided-model-research-only-not-unmodified-browser',
                                            'sourcePath': FRAME_OWNER, 'edits': PROVIDED_MODEL_GUARDS,
                                            'inputModelOrKOrKeysOrClocksChanged': False},
                'frontendPlan': old['frontend_plan'], 'journals': old['journals'], 'frames': old['frames'],
                'calibration': old['calibration'], 'virtualK': old['virtual_K'], 'python': old['python'],
                'node': '/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node',
                'nominalReference': str(pathlib.Path(sys.argv[3]).resolve()) if len(sys.argv) > 3 else str(output / 'nominal-result/raw.jsonl')}
    body = (json.dumps(manifest, indent=2) + '\n').encode()
    (output / 'closure.json').write_bytes(body)
    print(json.dumps({'closureSha256': sha(body), 'sourceFiles': len(files), 'pins': len(pins), 'notices': len(notices), 'exactInverses': len(derivation)}))

def freeze(bundle, case):
    assert case in ['nominal', 'prefix', 'wrong-image', 'shuffle']
    manifest_body = (bundle / 'closure.json').read_bytes()
    manifest = json.loads(manifest_body)
    for pin in manifest['pins']:
        assert sha(pathlib.Path(pin['path']).read_bytes()) == pin['sha256']
    for item in [*manifest['frames'], manifest['calibration'], manifest['frontendPlan'], *manifest['journals'].values()]:
        body = pathlib.Path(item['path']).read_bytes()
        assert len(body) == item['bytes'] and sha(body) == item['sha256']
    assert shutil.disk_usage('/tmp').free >= 512 * 1024**2
    assert shutil.disk_usage('/workspace').free >= 128 * 1024**2
    target = bundle / (case + '-plan.json')
    plan = {'schema': 'walkthu-current-v4-recovery-case/v1', 'closurePath': str(bundle / 'closure.json'),
            'closureSha256': sha(manifest_body), 'case': case, 'count': 301 if case == 'prefix' else 601,
            'sourceCase': 'prefix' if case == 'prefix' else 'nominal', 'output': str(bundle / (case + '-result')),
            'nominalRaw': manifest['nominalReference'],
            'nominalRawSha256': sha(pathlib.Path(manifest['nominalReference']).read_bytes()) if case != 'nominal' else None,
            'maximumExecutionSeconds': 105,
            'nodeHeapMiB': 512, 'cpuAffinity': [1]}
    with target.open('x') as stream:
        stream.write(json.dumps(plan, indent=2) + '\n')
    print(json.dumps({'case': case, 'planSha256': sha(target.read_bytes()), 'pixelsAndSourcesHeld': True}))

if sys.argv[1] == 'derive':
    derive(pathlib.Path(sys.argv[2]).resolve())
elif sys.argv[1] == 'freeze':
    freeze(pathlib.Path(sys.argv[2]).resolve(), sys.argv[3])
else:
    raise SystemExit('derive NEW_EXTERNAL_BUNDLE | freeze BUNDLE CASE')
