"""Aggregate authored H10 frontend absence; never export clocks or geometry."""
import collections
import hashlib
import json
import math
import pathlib
import re
import sys

source, target = map(pathlib.Path, sys.argv[1:])
assert source.stat().st_size <= 32 * 1024 * 1024
body = source.read_bytes()
trace = json.loads(body)
assert trace['overflow'] is False and trace['violations'] == []
requests = {(r['worker'], r['id']): r for r in trace['rows'] if r.get('direction') == 'request'}
out = {'schema': 'walkthu-authored-frontend-aggregate/v1',
       'traceSha256': hashlib.sha256(body).hexdigest(), 'responses': 0,
       'frontendState': {}, 'frontendReason': {}, 'frontendInputReason': {},
       'observationBins': {}, 'phaseReasons': {}, 'currentFeaturesBelow24': 0}


def count(table, key):
    # These fields contain library branch names / authored phases, never data IDs.
    if not isinstance(key, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,100}', key):
        key = 'UNKNOWN'
    table[key] = table.get(key, 0) + 1


for row in trace['rows']:
    if row.get('direction') != 'response':
        continue
    frontend = (row.get('diagnostics') or {}).get('frontend')
    if frontend is None:
        continue
    out['responses'] += 1
    for key, field in [('frontendState', 'state'), ('frontendReason', 'reason'), ('frontendInputReason', 'inputReason')]:
        count(out[key], frontend.get(field))
    n = frontend.get('observationCount')
    bucket = 'UNKNOWN' if type(n) is not int else '0' if n == 0 else '1-7' if n < 8 else '8-23' if n < 24 else '24-80'
    count(out['observationBins'], bucket)
    if type(n) is int and n < 24:
        out['currentFeaturesBelow24'] += 1
    phase = requests.get((row['worker'], row['id']), {}).get('authoredPhase', 'UNKNOWN')
    assert re.fullmatch(r'[A-Za-z0-9_-]{1,100}', phase)
    count(out['phaseReasons'].setdefault(phase, {}), row.get('reason'))

assert sum(out['observationBins'].values()) == out['responses']
assert sum(out['frontendState'].values()) == out['responses']
overhead = trace.get('inputLedger', {}).get('overhead', {})
out['instrumentationDurationSummary'] = {}
for key in ['cloneMs', 'encodeAndAccountMs', 'prePostMs', 'nativePostMs']:
    q = overhead.get(key)
    if q is not None:
        assert set(q) == {'n', 'sum', 'max'}
        assert all(type(x) in (int, float) and math.isfinite(x) and x >= 0 for x in q.values())
        out['instrumentationDurationSummary'][key] = q
draws = trace.get('drawMs', [])
assert all(type(x) in (int, float) and math.isfinite(x) and x >= 0 for x in draws)
out['authoredRenderDurationSummary'] = {'samples': len(draws), 'maxMs': max(draws, default=None)}
out['evidenceLimits'] = [
    'Complete frame-response denominator within this captured trace; an interrupted trace is not a complete scenario.',
    'Branch counts are direct upstream diagnostics, not physical cause, walking accuracy or valid-pose counts.',
    'Reported instrumentation/render durations do not identify the cause of a main-thread stall.',
    'No raw clocks, IDs, coordinates, images, poses or unrecorded messages are exported.'
]
assert hashlib.sha256(source.read_bytes()).hexdigest() == out['traceSha256']
with target.open('x') as stream:
    json.dump(out, stream, indent=2)
    stream.write('\n')
print(json.dumps(out))
