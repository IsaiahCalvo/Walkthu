# SPDX-License-Identifier: MIT
"""Whitelist integer support counters for retained retry/terminal events."""
import collections
import hashlib
import json
import pathlib
import sys

body = pathlib.Path(sys.argv[1]).read_bytes()
assert hashlib.sha256(body).hexdigest() == sys.argv[2]
raw = json.loads(body)
result = {'schema': 'walkthu-browser-runtime-failure-support-counts/v1', 'rawComparisonSha256': sys.argv[2]}
for role in ['baseline', 'candidate']:
    reasons = collections.Counter()
    events = []
    for row in raw[role]:
        response = row['result']
        tracking = response.get('tracking') or {}
        if tracking.get('phase') not in ['retry-waiting', 'lost']:
            continue
        reasons[response['reason']] += 1
        numerical = response['diagnostics']['numerical']
        counts = numerical['mappedSupport']
        if counts is not None:
            assert set(counts) == {'currentFeatures', 'mappedMatches', 'unmappedFeatures', 'prePoseLandmarkDenominator'}
            assert all(type(value) is int and 0 <= value <= 80 for value in counts.values())
        calls = numerical['pnpCallsThisInput']
        assert calls is None or type(calls) is int and calls >= 0
        events.append({'phase': tracking['phase'], 'reason': response['reason'], 'mappedSupport': counts,
                       'pnpCallsThisInput': calls, 'currentInputConsumed': numerical['currentInputConsumed'],
                       'canConfirmCurrent': response['canConfirmCurrent'], 'conditionalPlan': response['conditionalPlan']})
        assert response['canConfirmCurrent'] is False and response['conditionalPlan'] is None
    result[role] = {'reasonCounts': dict(reasons), 'eventsInOriginalOrder': events}
result['limits'] = ['Counters reported by the actual runtime, not an inferred physical cause or feature match accuracy.',
                    'Event order is retained without raw feature/Worker/frame IDs, coordinates or source-clock values.']
print(json.dumps(result, indent=2))
