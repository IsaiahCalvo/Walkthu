"""Separate generic321a authored wire evidence. Never acquired calibration/pose.

Common four-frame/clock/disposal gates are reused from the unchanged659 parser;
this protocol additionally requires the explicitly inspected generic asset binding
and actual initialized + per-result generic software context observations.
"""
import json
import re
from authored_flow import FIELDS as BASE_FIELDS, PREFIX as BASE_PREFIX, parse as base_parse, Evidence as BaseEvidence

PREFIX = 'WALKTHU_AUTHORED_GENERIC_FLOW_STATUS '
PROTOCOL = 'walkthu-authored-generic-flow-selftest/v1'
PINS = ('assetManifestSha256', 'frontendSha256', 'backendSha256', 'backendHostSha256',
        'softwareQualificationReceiptSha256', 'processingImplementationSha256')
ROLES = dict(frontendSha256='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9',
             backendSha256='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516',
             backendHostSha256='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8',
             softwareQualificationReceiptSha256='594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3')
EXTRA = set(PINS) | {'sourceKind', 'acquiredSamples', 'contextsCreated', 'contextFramesVerified'}
FIELDS = BASE_FIELDS | EXTRA


def expected_binding(manifest, processing):
    result = dict(ROLES, assetManifestSha256=manifest, processingImplementationSha256=processing)
    if any(type(v) is not str or re.fullmatch(r'[0-9a-f]{64}', v) is None for v in result.values()):
        raise ValueError('Explicit inspected generic asset/processing binding required')
    return result


def base(value):
    out = {k: value[k] for k in BASE_FIELDS}
    out['protocol'] = 'walkthu-authored-original-flow-selftest/v1'
    out['qualification'] = 'authored-native-wire-software-only'
    return out


def parse(text):
    if not text.startswith(PREFIX):
        return None
    if len(text) > 8192:
        raise ValueError('Generic authored marker size')
    def unique(items):
        out = {}
        for k, v in items:
            if k in out:
                raise ValueError('Duplicate generic authored field')
            out[k] = v
        return out
    v = json.loads(text[len(PREFIX):], object_pairs_hook=unique)
    if type(v) is not dict or set(v) != FIELDS or v['protocol'] != PROTOCOL:
        raise ValueError('Generic authored exact schema')
    if v['sourceKind'] != 'authored-packets-only' or type(v['acquiredSamples']) is not int or v['acquiredSamples'] != 0 or v['qualification'] != 'authored-generic-native-wire-software-only':
        raise ValueError('Generic authored source scope')
    base_parse(BASE_PREFIX + json.dumps(base(v)))
    for k, maximum in (('contextsCreated', 2), ('contextFramesVerified', 4)):
        if type(v[k]) is not int or not 0 <= v[k] <= maximum:
            raise ValueError('Generic authored bounded context count')
    if v['contextFramesVerified'] != v['completedFrames'] or v['contextsCreated'] < v['casesCompleted']:
        raise ValueError('Generic authored result/context counts inconsistent')
    present = [v[k] is not None for k in PINS]
    if any(present) != all(present):
        raise ValueError('Generic authored partial asset binding')
    for k in PINS:
        if v[k] is not None and (type(v[k]) is not str or re.fullmatch(r'[0-9a-f]{64}', v[k]) is None):
            raise ValueError('Generic authored digest')
    if any(v[k] is not None and v[k] != value for k, value in ROLES.items()):
        raise ValueError('Generic authored artifact role')
    if (v['contextsCreated'] or v['contextFramesVerified']) and not all(present):
        raise ValueError('Generic authored observed context without bound assets')
    return v


class Evidence:
    def __init__(self, expected):
        if type(expected) is not dict or set(expected) != set(PINS) or expected != expected_binding(expected.get('assetManifestSha256'), expected.get('processingImplementationSha256')):
            raise ValueError('Reviewed generic binding required')
        self.expected = dict(expected)
        self.previous = None
        self.common = BaseEvidence()

    def accept(self, value):
        if value is None:
            return 'unknown'
        if any(value[k] is not None and value[k] != self.expected[k] for k in PINS):
            raise ValueError('Generic authored inspected APK binding mismatch')
        old = self.previous
        if old and old['phase'] in ('completed', 'failed', 'cancelled') and value != old:
            raise ValueError('Generic authored terminal scope changed')
        if old and (any(value[k] < old[k] for k in ('contextsCreated', 'contextFramesVerified')) or
                    any(old[k] is not None and value[k] != old[k] for k in PINS)):
            raise ValueError('Generic authored context/binding changed')
        result = self.common.accept(base(value))
        self.previous = value
        if result == 'passed-authored-wire-only':
            if value['contextsCreated'] != 2 or value['contextFramesVerified'] != 4 or any(value[k] != self.expected[k] for k in PINS):
                raise ValueError('Generic authored complete contexts required')
            return 'passed-authored-generic-wire-only'
        return result
