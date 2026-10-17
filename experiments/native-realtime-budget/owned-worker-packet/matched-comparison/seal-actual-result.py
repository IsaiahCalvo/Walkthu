"""Seal safe ABBA aggregates; full packets, profiles and responses remain external."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import statistics


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(chunk)
    return {'path': str(path), 'bytes': path.stat().st_size, 'sha256': h.hexdigest()}


def write(path, value):
    path.write_text(json.dumps(value, indent=2) + '\n')


def stats(values):
    return {'count': len(values), 'minimumMs': min(values),
            'medianMs': statistics.median(values), 'meanMs': statistics.mean(values),
            'maximumMs': max(values)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--plan', required=True, type=Path)
    parser.add_argument('--destination', required=True, type=Path)
    args = parser.parse_args()
    out, dest = args.output.resolve(), args.destination.resolve()
    receipt = json.loads((out / 'receipt.json').read_text())
    result = json.loads((out / 'actual/result.json').read_text())
    assert receipt['status'] == result['status'] == 'passed'
    assert receipt['source_before'] and receipt['source_after'] and receipt['source_unchanged']
    assert receipt['exit_code'] == 0 and receipt['remaining_owned'] == receipt['remaining_groups'] == []
    assert digest(args.plan)['sha256'] == receipt['plan_sha256']
    assert result['scheduledContexts'] == len(result['cells']) == 12
    assert result['scheduledProcessCalls'] == result['attemptedProcessCalls'] == result['fulfilledProcessCalls'] == 16
    assert result['browserClosed'] and all(result['serverClosures'])
    assert not Path('/proc', str(receipt['pid'])).exists()
    try:
        os.killpg(receipt['pid'], 0)
    except ProcessLookupError:
        pass
    else:
        raise AssertionError('owned process group remains')
    dest.mkdir(parents=True, exist_ok=False)
    for source, target in [('receipt.json', 'receipt.json'), ('stdout.log', 'stdout.txt'),
                           ('resource-samples.jsonl', 'resource-samples.jsonl'),
                           ('affinity-observations.jsonl', 'affinity-observations.jsonl'),
                           ('actual/result.json', 'result.json')]:
        shutil.copyfile(out / source, dest / target)
    shutil.copyfile(args.plan, dest / 'runtime-plan.json')
    groups, methods = {}, {}
    for cell in result['cells']:
        assert cell['status'] == 'passed' and cell['checksPassed'] and cell['contextClosed']
        assert cell['disposal']['disposed'] and cell['retirement']['abiDisposalConfirmed']
        assert cell['retirement']['workerTerminationRequested']
        assert all(item['status'] == 'passed' for item in cell['cleanup'])
        method = methods.setdefault(cell['method'], {'initializeWallMs': [], 'callerWallMs': [],
            'workerMs': [], 'preFrontendMs': [], 'frontendMs': [], 'afterFrontendMs': []})
        method['initializeWallMs'].append(cell['initializeWallMs'])
        for call in cell['calls']:
            assert call['status'] == 'passed'
            method['callerWallMs'].append(call['callerWallMs'])
            for key in ['workerMs', 'preFrontendMs', 'frontendMs', 'afterFrontendMs']:
                method[key].append(call['workerPhases'][key])
            key = (cell['id'], call['sequence'])
            group = groups.setdefault(key, {'sourceCase': cell['id'], 'sequence': call['sequence'],
                'originalPacketSha256': call['originalPacketSha256'],
                'sourceIdentitySha256': call['sourceIdentitySha256'],
                'normalizedResponseSha256': call['normalizedResponseSha256'], 'calls': []})
            for name in ['originalPacketSha256', 'sourceIdentitySha256', 'normalizedResponseSha256']:
                assert group[name] == call[name]
            group['calls'].append({'method': cell['method'], 'orderIndex': cell['orderIndex'],
                'callerWallMs': call['callerWallMs'], 'workerPhases': call['workerPhases']})
    assert len(groups) == 4
    for group in groups.values():
        assert [c['method'] for c in group['calls']] == ['oldcopy', 'receiveowned', 'receiveowned', 'oldcopy']
        group['callerMeanByMethodMs'] = {m: statistics.mean(c['callerWallMs'] for c in group['calls'] if c['method'] == m) for m in methods}
    raw_path = out / 'actual/external-authored-records.jsonl'
    raw_digest = digest(raw_path)
    assert raw_digest['sha256'] == result['rawSha256'] and raw_digest['bytes'] == result['rawBytes']
    responses = candidates = qualified = metric = creations = 0
    tokens, states = set(), {}
    for line in raw_path.open():
        row = json.loads(line)
        if row['kind'] == 'actual-owned-create':
            creations += 1
            context = row['softwareContext']['creationContext']
            for name in ['module_instance_token', 'owner_binding']:
                assert context[name] not in tokens
                tokens.add(context[name])
        if row['kind'] == 'actual-response':
            response = row['response']
            responses += 1
            candidates += response['backend']['conditionalEligible'] is True
            qualified += response['nativeQualified'] is True
            metric += response['metricPose'] is not None
            state = response['diagnostic']['state']
            states[state] = states.get(state, 0) + 1
    assert responses == 16 and creations == 12 and len(tokens) == 24
    assert candidates == qualified == metric == 0
    aggregate = {'schema': 'owned-worker-matched-safe-aggregate/v1', 'status': 'passed',
        'contexts': creations, 'scheduledCalls': 16, 'attemptedCalls': responses,
        'fulfilledCalls': result['fulfilledProcessCalls'], 'passedCalls': 16,
        'methods': {name: {key: stats(values) for key, values in fields.items()} for name, fields in methods.items()},
        'sourcePacketGroups': list(groups.values()), 'freshDistinctOwnerTokens': len(tokens),
        'diagnosticStates': states, 'conditionalEligible': candidates, 'nativeQualified': qualified,
        'nonNullMetricPoses': metric, 'acquiredSamples': 0,
        'conclusion': 'Normalized response parity and lifecycle passed; no consistent targeted timing benefit demonstrated.',
        'directPacketHelperTimerAvailable': False, 'sustainedLiveQualification': False,
        'physicalAccuracy': None, 'previousLiveFailuresRemainFailed': True}
    write(dest / 'aggregate.json', aggregate)
    write(dest / 'terminal.json', {'schema': 'owned-worker-matched-actual-terminal/v1',
        'status': 'completed', 'actualToolSession': 1473, 'actualToolExitCode': 0,
        'supervisorElapsedS': receipt['elapsed_s'], 'wholeDeadlineS': 180, 'executionDeadlineS': 170,
        'outerCommandDeadlineS': 185, 'exactOuterWallS': None,
        'supervisorReceiptSha256': digest(out / 'receipt.json')['sha256'],
        'planSha256': receipt['plan_sha256'], 'sourcePins': 1517,
        'sourceBefore': True, 'sourceAfter': True, 'remaining_owned': [], 'remaining_groups': [],
        'ownedLeaderAbsent': True, 'ownedProcessGroupAbsent': True,
        'cpuLeaseReleased': [3, 4], 'noReplayOrRetry': True})
    external = [raw_path, out / 'actual/oldcopy-actual-bridge.mjs', out / 'actual/receiveowned-actual-bridge.mjs']
    write(dest / 'external-inventory.json', {'schema': 'external-authored-matched-inventory/v1',
        'rawDataCommitted': False, 'files': [digest(path) for path in external]})
    print(json.dumps({'status': 'sealed-safe-aggregates', 'contexts': creations, 'calls': responses,
                      'destination': str(dest)}))


if __name__ == '__main__':
    main()
