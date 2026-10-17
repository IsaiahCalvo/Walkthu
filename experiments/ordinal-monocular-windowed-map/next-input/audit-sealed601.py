#!/usr/bin/env python3
"""MIT. Read-only journal opportunity counts; never invokes an estimator."""
import argparse, collections, hashlib, json, pathlib

ROOT = pathlib.Path('/workspace/scratch/indoor-runtime/experiments/ordinal-monocular-public-replay/streaming320/long601')
PLAN_SHA = 'f5cf889533e470978a4090b2bcab2906f9dfaa59f85404f2f40de70dddb2f5cd'
NOMINAL_SHA = 'd05a707210c9e692593b4539492cbfcb2746fc887befa5c9a7032b26a8834ec6'

def sha(raw):
    return hashlib.sha256(raw).hexdigest()

def runs(ordinals):
    output = []
    for ordinal in ordinals:
        if output and ordinal == output[-1]['last'] + 1:
            output[-1]['last'] = ordinal
            output[-1]['count'] += 1
        else:
            output.append({'first': ordinal, 'last': ordinal, 'count': 1})
    return output

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=pathlib.Path, required=True)
    args = parser.parse_args()
    plan_path = ROOT / 'plan.json'
    inventory_path = ROOT / 'results/actual905-v1/external-inventory.json'
    plan_raw, inventory_raw = plan_path.read_bytes(), inventory_path.read_bytes()
    assert sha(plan_raw) == PLAN_SHA
    plan, inventory = json.loads(plan_raw), json.loads(inventory_raw)
    record = next(x for x in inventory['files'] if pathlib.Path(x['path']).name == 'nominal.jsonl')
    journal_path = pathlib.Path(record['path'])
    raw = journal_path.read_bytes()
    assert len(raw) == record['bytes'] == 6649729 and sha(raw) == record['sha256'] == NOMINAL_SHA
    rows = [json.loads(line) for line in raw.splitlines()]
    assert len(rows) == len(plan['frames']) == 601
    ids, sources = [], []
    for ordinal, row in enumerate(rows):
        frame, header, dto = row['input'], row['providedSource'], row['localPort']
        planned = plan['frames'][ordinal]
        assert frame['readOrdinal'] == header['readOrdinal'] == dto['readOrdinal'] == ordinal
        assert frame['requestSequence'] == ordinal + 1 and frame['skippedReadAttempts'] == 0
        assert header['sourceIndex'] == planned['sourceIndex'] and header['sourceNs'] == planned['sourceNs']
        assert header['sourceImageSha256'] == planned['sha256']
        assert header['processingSha256'] == frame['processingImplementationSha256'] == plan['processing_sha256']
        assert header['K'] == plan['virtual_K'] and header['providedCalibrationSha256'] == plan['calibration']['sha256']
        assert frame['features'] == dto['features'] and len(frame['features']) <= 80
        assert dto['state'] in ('observed', 'seeded', 'unknown')
        assert dto['state'] == 'observed' or not frame['features']
        assert all(frame[k] is None for k in ('captureClock', 'rawCaptureTimestampNs', 'nativeFrameId', 'sourceCameraOrdinal'))
        feature_ids = {x['id'] for x in frame['features']}
        assert len(feature_ids) == len(frame['features'])
        ids.append(feature_ids)
        sources.append(int(header['sourceNs']))
    assert all(a < b for a, b in zip(sources, sources[1:]))
    later = range(201, 601)
    eligible = [i for i in later if len(ids[i]) >= 24]
    adjacent = [i for i in later if len(ids[i - 1] & ids[i]) >= 24]
    four = [i for i in range(204, 601) if len(set.intersection(*ids[i - 3:i + 1])) >= 24]
    # This mirrors only the historical-ID count prerequisite, not anchor geometry.
    possible_pair = [i for i in later if any(len(ids[i] & ids[j]) >= 24 for j in range(max(0, i - 63), i))]
    result = {
        'schema': 'walkthu-windowed-next-input-read-only-opportunity-audit/v1',
        'execution': 'metadata-and-feature-ID-sets-only-no-estimator-image-decode-frontend-or-GT',
        'plan': {'path': str(plan_path), 'sha256': PLAN_SHA},
        'inventory': {'path': str(inventory_path), 'sha256': sha(inventory_raw)},
        'journal': {'path': str(journal_path), 'bytes': len(raw), 'sha256': NOMINAL_SHA, 'rows': len(rows)},
        'auditSourceSha256': sha(pathlib.Path(__file__).read_bytes()),
        'laterReadRange': [201, 600],
        'laterStates': dict(collections.Counter(rows[i]['localPort']['state'] for i in later)),
        'atLeast24CurrentFeatures': {'count': len(eligible), 'runs': runs(eligible)},
        'atLeast24AdjacentSurvivingIDs': {'count': len(adjacent), 'runs': runs(adjacent)},
        'atLeast24IDsAcrossFourConsecutiveReads': {'endingReadCount': len(four), 'endingReadRuns': runs(four)},
        'atLeast24CommonIDsWithAnyPastReadWithin63': len(possible_pair),
        'originalSourceOrderAndAllHeaderModelFeatureJoinsChecked': True,
        'originalUnknownCaptureClockAndIdentityPreserved': True,
        'rawCoordinatesIDsPosesSourceValuesPublished': False,
        'geometricBootstrapAcceptedPnPBirthAndLaterCheck': 'UNRUN-UNKNOWN',
        'defaultOrNumericGeometryChanged': False,
    }
    assert journal_path.read_bytes() == raw and plan_path.read_bytes() == plan_raw and inventory_path.read_bytes() == inventory_raw
    result['inputPrePostBytesHeld'] = True
    args.output.write_text(json.dumps(result, indent=2) + '\n')

if __name__ == '__main__':
    main()
