"""Strict primitive collection for the separate authored OriginalFlow wire check.

This never supplies acquired calibration, camera ACKs, pose or numerical parity.
"""
import json
import math
import re

PREFIX = 'WALKTHU_AUTHORED_ORIGINAL_FLOW_STATUS '
PROTOCOL = 'walkthu-authored-original-flow-selftest/v1'
FIELDS = {'protocol', 'phase', 'reason', 'currentCase', 'expectedFrames',
          'completedFrames', 'casesCompleted', 'observations160First',
          'observations160Second', 'observations240First', 'observations240Second',
          'backendEmissions', 'frontendDisposals', 'backendDisposals',
          'workerTerminationRequests', 'assetsStopped', 'maxJsHeartbeatGapMs',
          'responsivenessRealm', 'qualification', 'numericalParity',
          'geometricVerification', 'nativeQualified', 'metricPose',
          'consumedNs160First', 'consumedNs160Second', 'consumedNs240First', 'consumedNs240Second'}
COUNTS = ('completedFrames', 'casesCompleted', 'backendEmissions',
          'frontendDisposals', 'backendDisposals', 'workerTerminationRequests', 'assetsStopped')
OBSERVATIONS = ('observations160First', 'observations160Second',
                'observations240First', 'observations240Second')
CLOCKS = ('consumedNs160First', 'consumedNs160Second', 'consumedNs240First', 'consumedNs240Second')


def parse(text):
    if not text.startswith(PREFIX):
        return None
    if len(text) > 8192:
        raise ValueError('Authored OriginalFlow marker size')
    def unique(pairs):
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError('Duplicate authored OriginalFlow field')
            result[key] = value
        return result
    value = json.loads(text[len(PREFIX):], object_pairs_hook=unique)
    if type(value) is not dict or set(value) != FIELDS or value['protocol'] != PROTOCOL:
        raise ValueError('Authored OriginalFlow schema')
    if value['phase'] not in ('idle', 'starting-assets', 'waiting-host', 'initializing',
                              'processing', 'retiring', 'completed', 'cancelled', 'failed'):
        raise ValueError('Authored OriginalFlow phase')
    if type(value['reason']) is not str or re.fullmatch(r'[a-z0-9-]{1,96}', value['reason']) is None:
        raise ValueError('Authored OriginalFlow reason')
    if value['currentCase'] not in (None, '160x120', '240x240') or type(value['expectedFrames']) is not int or value['expectedFrames'] != 4:
        raise ValueError('Authored OriginalFlow fixed denominator')
    for key in COUNTS:
        maximum = 4 if key in ('completedFrames', 'backendEmissions') else 2
        if type(value[key]) is not int or not 0 <= value[key] <= maximum:
            raise ValueError('Authored OriginalFlow bounded count')
    for key in OBSERVATIONS:
        if value[key] is not None and (type(value[key]) is not int or not 0 <= value[key] <= 512):
            raise ValueError('Authored OriginalFlow observation count')
    for key in CLOCKS:
        clock = value[key]
        if clock is not None and (type(clock) is not str or re.fullmatch(r'0|[1-9][0-9]{0,18}', clock) is None or int(clock) > 2**63 - 1):
            raise ValueError('Authored OriginalFlow raw consumed clock')
    for first, second in ((CLOCKS[0], CLOCKS[1]), (CLOCKS[2], CLOCKS[3])):
        if value[second] is not None and (value[first] is None or int(value[second]) < int(value[first])):
            raise ValueError('Authored OriginalFlow clock order')
    gap = value['maxJsHeartbeatGapMs']
    if type(gap) not in (int, float) or not math.isfinite(gap) or gap < 0:
        raise ValueError('Authored OriginalFlow heartbeat')
    if (value['responsivenessRealm'] != 'react-native-js' or
            value['qualification'] != 'authored-native-wire-software-only' or
            value['numericalParity'] != 'failed' or value['geometricVerification'] is not None or
            value['nativeQualified'] is not False or value['metricPose'] is not None):
        raise ValueError('Authored OriginalFlow authority scope')
    return value


class Evidence:
    def __init__(self):
        self.previous = None

    def accept(self, value):
        if value is None:
            return 'unknown'
        old = self.previous
        if old:
            if any(value[k] < old[k] for k in COUNTS + ('maxJsHeartbeatGapMs',)):
                raise ValueError('Authored OriginalFlow counter rewind')
            if any(old[k] is not None and value[k] != old[k] for k in OBSERVATIONS + CLOCKS):
                raise ValueError('Authored OriginalFlow completed observation changed')
            if old['phase'] in ('completed', 'cancelled', 'failed') and value != old:
                raise ValueError('Authored OriginalFlow terminal scope changed')
        self.previous = value
        if value['phase'] in ('failed', 'cancelled'):
            return 'failed'
        if value['phase'] == 'completed':
            if (value['completedFrames'] != 4 or value['backendEmissions'] != 4 or
                    any(value[k] != 2 for k in ('casesCompleted', 'frontendDisposals',
                        'backendDisposals', 'workerTerminationRequests', 'assetsStopped')) or
                    [value[k] for k in OBSERVATIONS] != [12, 12, 36, 36] or
                    any(value[k] is None for k in CLOCKS) or
                    value['maxJsHeartbeatGapMs'] > 250):
                raise ValueError('Authored OriginalFlow incomplete completion')
            return 'passed-authored-wire-only'
        return 'unknown'
