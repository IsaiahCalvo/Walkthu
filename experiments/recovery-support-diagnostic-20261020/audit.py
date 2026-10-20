# SPDX-License-Identifier: MIT
"""Bounded source/cache audit. No pixel decode, estimator or customer input."""
import hashlib
import json
import pathlib
import subprocess
import sys
import time

start = time.monotonic()
root = pathlib.Path(__file__).resolve().parents[2]
out = pathlib.Path(sys.argv[1]).resolve()
assert out != root and root not in out.parents
assert not out.exists()
out.mkdir(mode=0o700)
source_commit = 'a148f9fdde0d6e705a546faab4c039c718ac40fe'
base = root / 'experiments/ordinal-monocular-map-recovery'
plan_path = base / 'diagnostics/plan.json'
plan_body = plan_path.read_bytes()
assert hashlib.sha256(plan_body).hexdigest() == '767762a244e0c1d66fe6489982fbc896ede274fe11414f7a8429c1c92958575b'
plan = json.loads(plan_body)
paths = ['experiments/ordinal-monocular-map-recovery/owner.mjs',
         'experiments/ordinal-monocular-streaming-tracking/tracker.mjs',
         'experiments/ordinal-monocular-tracking-v2/pnp.mjs',
         'experiments/ordinal-monocular-map-recovery/diagnostics/backend/ordinal-monocular-tracking-v2/pnp.mjs',
         'experiments/ordinal-monocular-map-recovery/public-replay/backend/ordinal-monocular-tracking-v2/pnp.mjs',
         'experiments/ordinal-monocular-map-recovery/pool-audit/backend/ordinal-monocular-tracking-v2/pnp.mjs',
         'experiments/ordinal-monocular-map-recovery/diagnostics/results/actual2107-v1/safe-counts.json',
         'experiments/ordinal-monocular-map-recovery/pool-audit/results/actual305-v1/safe-counts.json',
         'apps/web/src/components/viewer/indoor-tracking/camera-observations.ts',
         'apps/web/src/components/viewer/indoor-tracking/browser-gauge/controller.ts',
         'apps/web/src/components/viewer/indoor-tracking/browser-gauge/runtime.mjs',
         'apps/web/src/components/viewer/indoor-tracking/browser-gauge/processing-id.mjs']
pins = {}
for name in paths:
    body = (root / name).read_bytes()
    assert body == subprocess.check_output(['git', 'show', source_commit + ':' + name], cwd=root)
    pins[name] = hashlib.sha256(body).hexdigest()

def verify(item):
    path = pathlib.Path(item['path'])
    body = path.read_bytes()
    assert len(body) == item['bytes'] and hashlib.sha256(body).hexdigest() == item['sha256']

assert len(plan['frames']) == 601
for item in plan['frames']:
    verify(item)
for item in plan['journals'].values():
    verify(item)
verify(plan['calibration'])
verify(plan['frontend_plan'])

camera = (root / paths[8]).read_text()
controller = (root / paths[9]).read_text()
runtime = (root / paths[10]).read_text()
assert 'const { data: _pixels, ...provenance } = frame;' in camera
assert 'onFeatureFrame?.(provenance, featureObservations)' in camera
assert 'send("frame", { frame, observations });' in controller
assert "'data' in f" in runtime
assert 'createMissRetryPlanTrackingSession' in runtime
assert 'createStreamingCameraRecoveryOwner' not in runtime
historical = json.loads((base / 'diagnostics/results/actual2107-v1/safe-counts.json').read_text())
nominal = next(x for x in historical['diagnostics'] if x['case'] == 'nominal')
canonical_pnp = pins[paths[2]]
result = {'schema': 'walkthu-recovery-support-source-cache-audit/v1',
          'sourceCommit': source_commit, 'sourcePinsHeld': True, 'sourcePins': pins,
          'historicalPlanSha256': hashlib.sha256(plan_body).hexdigest(),
          'journalInputs': {name: {'bytes': item['bytes'], 'sha256': item['sha256']} for name, item in plan['journals'].items()},
          'cache': {'all601ImageHashesMatch': True, 'allFourJournalHashesMatch': True,
                    'calibrationHashMatches': True, 'frontendPlanHashMatches': True,
                    'priorRecoveryRawFilesPresent': sum(pathlib.Path(item['path']).is_file() for item in plan['priorRecovery'].values()),
                    'priorRecoveryRawFilesExpected': len(plan['priorRecovery']),
                    'pixelDecodeExecuted': False, 'estimatorExecuted': False},
          'numericalSourceCurrentness': {role: {'sha256': pins[name], 'matchesCurrentCanonicalPnP': pins[name] == canonical_pnp}
             for role, name in [('canonical', paths[2]), ('historical2107', paths[3]), ('historical905', paths[4]), ('historicalPool305', paths[5])]},
          'existingHistoricalNominalCounters': {'archiveComparisons': nominal['frames']['archiveComparisons'],
             'currentDescriptorsAtLeast24': nominal['frames']['currentDescriptorsAtLeast24'],
             'maximumMutualCandidates': max(map(int, nominal['candidateCounts'])),
             'forwardRejectionReasons': nominal['forwardReasons'], 'newExecution': False},
          'browserSeam': {'pixelDataStrippedBeforeGaugeHandoff': True, 'workerFrameForbidsPixelData': True,
                          'runtimeSelectsDescriptorRecovery': False, 'selectedBrowserProtocolOffersDescriptorImages': False},
          'physicalRevisitFalsePositiveRate': None,
          'limits': ['Read-only current source/cache audit, not a fresh descriptor or numerical replay.',
                     'Historical2107/pool305 outputs remain historical and use a different PnP body from current canonical source.',
                     'Existing601 images and journals are available; missing old recovery outputs prevent their literal reuse as current parity targets.',
                     'No physical landmarks, new/old ID associations, camera times or location are inferred.']}
for name, digest in pins.items():
    assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest
result['elapsedSeconds'] = time.monotonic() - start
result['auditSourceSha256'] = hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()
(out / 'safe-audit.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps({'sourcePins': len(pins), 'imagePins': 601, 'journalPins': 4,
                  'elapsedSeconds': result['elapsedSeconds'], 'estimatorExecuted': False,
                  'safeAuditSha256': hashlib.sha256((out / 'safe-audit.json').read_bytes()).hexdigest()}))
