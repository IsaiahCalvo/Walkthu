"""Metadata/source-only exclusion audit. No images or numerical packages imported."""
import hashlib
import json
import os
from pathlib import Path
import resource
import sys
import time

started = time.monotonic()
plan_path, expected, output_path = sys.argv[1:4]
raw = Path(plan_path).read_bytes()
assert hashlib.sha256(raw).hexdigest() == expected
plan = json.loads(raw)
assert plan['cpu'] == [4] and plan['wholeSeconds'] == 30 and plan['ownBytes'] == 64 * 1024**2
os.sched_setaffinity(0, {4})
resource.setrlimit(resource.RLIMIT_AS, (plan['ownBytes'],) * 2)
out = Path(output_path)
assert out.is_absolute() and not out.exists()
out.mkdir()


def pin(path):
    path = Path(path)
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return {'path': str(path), 'realpath': str(path.resolve()), 'bytes': path.stat().st_size, 'sha256': digest.hexdigest()}


def held():
    return all(pin(p['path']) == p for p in plan['pins'])


def memory():
    stat = dict((key, int(value)) for key, value in (line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()))
    current = int(Path('/sys/fs/cgroup/memory.current').read_text())
    keys = ('anon', 'shmem', 'kernel', 'file_dirty', 'file_writeback', 'unevictable')
    return {'memoryCurrentBytes': current, 'memoryStatBytesAndCounters': stat, 'conservativeAccountedBytes': sum(stat[k] for k in keys)}


def oom():
    return dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())


receipt = {'schema': plan['schema'], 'planSha256': expected, 'status': 'pending', 'success': False,
           'sourcePreHeld': False, 'sourcePostHeld': False, 'cpu': sorted(os.sched_getaffinity(0)),
           'memoryBefore': memory(), 'oomBefore': oom(), 'reason': None,
           'imagesRead': False, 'geometryExecuted': False, 'numericalPackagesImported': False,
           'rawIdsCoordinatesPixelsPosesExported': False, 'childProcessesStarted': 0}
(out / 'receipt.json').write_text(json.dumps(receipt) + '\n')
try:
    assert receipt['memoryBefore']['conservativeAccountedBytes'] + plan['ownBytes'] + plan['otherGrowthBytes'] + plan['insideFloorBytes'] < 15 * 1024**3
    assert held(), 'source-precondition'
    receipt['sourcePreHeld'] = True
    runtime = json.loads(Path(plan['runtimeInputPlan']).read_text())
    assert runtime['tracker_path'] == plan['tracker']
    assert runtime['observation_adapter_path'] == plan['adapter']
    assert runtime['local_port_path'] == plan['port']
    assert runtime['producer_path'] == plan['producer']
    # driver_path is an inherited declaration; runtime commands actually exec H/driver.mjs.
    actual = json.loads(Path(plan['actualExecutionPlan']).read_text())
    assert any(c['label'] == 'streaming905' and plan['commands'] in c['argv'] for c in actual['commands'])
    selected = [plan[k] for k in ('tracker', 'adapter', 'port', 'producer', 'driver', 'commands', 'vendor')]
    for path in selected:
        expected_pin = actual['inputs'][path]
        current = pin(path)
        assert current['realpath'] == expected_pin['realpath'] and current['bytes'] == expected_pin['bytes'] and current['sha256'] == expected_pin['sha256']
    rows, previous, first_context, count = [], None, None, 0
    with Path(plan['journal']).open() as stream:
        for index, line in enumerate(stream):
            record = json.loads(line)
            header, dto, incoming = record['providedSource'], record['localPort'], record['input']
            assert header['case'] == 'nominal' and header['readOrdinal'] == index and header['sourceIndex'] == index
            assert header['width'] == 320 and header['height'] == 240
            assert header['receiptBeforeMs'] == index * 50 and header['receiptAfterMs'] == index * 50 + 1
            assert header['K'] == runtime['virtual_K']
            context = [header[k] for k in ('width', 'height', 'pixelTransformId', 'processingSha256', 'providedCalibrationSha256')]
            context += [incoming[k] for k in ('epoch', 'ownerEpoch', 'imageFrameId', 'pixelTransformId')]
            if first_context is None:
                first_context = context
            assert context == first_context
            assert incoming['readOrdinal'] == index and dto['readOrdinal'] == index
            assert all(incoming[k] is None for k in ('captureClock', 'rawCaptureTimestampNs', 'nativeFrameId', 'sourceCameraOrdinal'))
            assert dto['captureTimestamp'] is None and dto['nativeFrameId'] is None
            assert dto['features'] == incoming['features']
            if 213 <= index <= 217:
                rows.append({'readIndex': index, 'localPortState': dto['state'], 'features': len(dto['features']),
                             'sameTransformedPixelHashAsPreceding': header['pixelsSha256'] == previous['pixelsSha256'],
                             'fixedContextAndIncreasingReceiptVerified': True})
            previous = header
            count += 1
            if index == 217:
                break
    assert count == 218 and len(rows) == 5
    assert [r['localPortState'] for r in rows] == ['observed', 'observed', 'observed', 'unknown', 'seeded']
    assert [r['features'] for r in rows] == [51, 51, 51, 0, 0]
    assert not any(r['sameTransformedPixelHashAsPreceding'] for r in rows)
    result = {'schema': 'walkthu-fixed-public-frontend-absence-exclusion/v1', 'metadataPrefixReads': count, 'rows': rows,
              'directlyRecordedTrackerReason': None, 'directlyRecordedQualityCountsAt216': None,
              'inferredTrackerReasonAt216': 'insufficient-consistent-tracks',
              'inferenceScope': 'exact frozen producer/tracker/adapter/driver branch exclusion, not directly recorded telemetry',
              'inferredRetainedCountUpperBoundAt216': 25, 'previousTrackerPointCountInferred': 51,
              'requiredUnobservedNextMeasurement': ['frontend reason', 'seeded/previous/forwardAccepted/retained/retainedRatio', 'observation adapter reason and reset/retired counts'],
              'physicalCause': 'unknown', 'rawIdsCoordinatesPixelsPosesExported': False}
    (out / 'safe-findings.json').write_text(json.dumps(result, indent=2) + '\n')
    receipt['status'] = 'completed-source-metadata-audit-not-replay'
except BaseException as error:
    receipt['reason'] = type(error).__name__ + ':' + str(error)
    receipt['status'] = 'failed'
finally:
    receipt['sourcePostHeld'] = held()
    receipt['elapsedSeconds'] = time.monotonic() - started
    receipt['peakProcessRssBytes'] = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss * 1024
    receipt['memoryAfter'] = memory()
    receipt['oomAfter'] = oom()
    receipt['outputBytesBeforeFinalReceipt'] = sum(p.stat().st_size for p in out.iterdir() if p.is_file())
    receipt['success'] = (receipt['status'].startswith('completed') and receipt['sourcePostHeld'] and receipt['oomBefore'] == receipt['oomAfter'] and
                          receipt['elapsedSeconds'] <= 30 and receipt['peakProcessRssBytes'] <= plan['ownBytes'] and receipt['outputBytesBeforeFinalReceipt'] <= 256 * 1024)
    (out / 'receipt.json').write_text(json.dumps(receipt, indent=2) + '\n')
    print(json.dumps({key: receipt[key] for key in ('success', 'reason', 'elapsedSeconds', 'peakProcessRssBytes', 'sourcePreHeld', 'sourcePostHeld')}))
raise SystemExit(0 if receipt['success'] else 1)
