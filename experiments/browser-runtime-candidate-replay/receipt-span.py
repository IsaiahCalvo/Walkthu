# SPDX-License-Identifier: MIT
"""Summarize receipt-only span of an already frozen private replay's longest run."""
import hashlib
import json
import pathlib
import sys

raw_path = pathlib.Path(sys.argv[1])
body = raw_path.read_bytes()
assert hashlib.sha256(body).hexdigest() == sys.argv[2]
raw = json.loads(body)
result = {'schema': 'walkthu-browser-runtime-receipt-run-span/v1', 'rawComparisonSha256': sys.argv[2]}
for role in ['baseline', 'candidate']:
    streams = {}
    best = {'frames': 0, 'originalReceiptSpanMs': None}
    tracking_replies = 0
    for row in raw[role]:
        response = row['result']
        # Only frame responses have this actual ingress diagnostic.
        if response.get('diagnostics', {}).get('ingress') is None:
            continue
        previous = streams.get(row['worker'])
        accepted = response['kind'] == 'camera-gauge' and response.get('tracking', {}).get('phase') == 'tracking'
        if not accepted:
            streams[row['worker']] = None
            continue
        tracking_replies += 1
        assert response['sourceQualified'] is False
        assert response['metricScale'] is None and response['positionM'] is None
        assert response['walkingHeadingRad'] is None and response['physicalUp'] is None
        assert response['hardwareQualified'] is False and response['calibrationQualified'] is False
        assert response['conditionalPlan'] is None
        receipt = response['provenance']['receiptClock']
        generation = response['numericalMap']['generation']
        domain = (receipt['id'], receipt['epoch'], receipt['domain'], receipt['semantics'], receipt['unit'], generation)
        assert receipt['semantics'] == 'receipt-only' and receipt['unit'] == 'ms'
        if previous is None or previous['domain'] != domain:
            current = {'domain': domain, 'first': receipt['value'], 'last': receipt['value'], 'frames': 1}
        else:
            assert receipt['value'] >= previous['last']
            current = {**previous, 'last': receipt['value'], 'frames': previous['frames'] + 1}
        streams[row['worker']] = current
        if current['frames'] > best['frames']:
            best = {'frames': current['frames'], 'originalReceiptSpanMs': current['last'] - current['first']}
    result[role] = {**best, 'trackingRepliesWithAllUnknownAuthorityInvariants': tracking_replies,
                    'sourceQualified': False, 'metricScale': None, 'positionM': None,
                    'walkingHeadingRad': None, 'physicalUp': None, 'hardwareQualified': False,
                    'calibrationQualified': False, 'conditionalPlan': None}
result['limits'] = ['Aggregate original browser receipt-point difference only, not camera acquisition duration or physical travel.',
                    'Nontracking or measurement-absence frame breaks the run; different software map generations never join.']
print(json.dumps(result, indent=2))
