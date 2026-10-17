"""MIT. Private RawVerified→diagnostic rows; never cursor/runtime/candidate admission."""
import copy
import hashlib
import importlib.util
import json
import math
from pathlib import Path

_CLASSIFIER = Path(__file__).resolve().parents[1]/'basalt-optimizer-admission/classify.py'
_spec = importlib.util.spec_from_file_location('native_accuracy_optimizer_metadata', _CLASSIFIER)
_solver = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_solver)
SCOPE_KEYS = ('source_clock', 'clock_epoch', 'frame_epoch', 'artifact_sha256',
              'calibration_sha256', 'config_sha256', 'processing_sha256')
RAW_KEYS = {'index', 'diagnosticOutput', 'nativeContext', 'registration', 'policyDecision'}
DECLARATION_KEYS = {'schema', 'source_clock', 'clock_epoch', 'frame_epoch',
    'image_processing_identity', 'processing_implementation_sha256', 'profile_restart_key',
    'calibration_sha256', 'config_sha256', 'source_vector_frame', 'accel_unit', 'gyro_unit'}


def _need(ok, reason):
    if not ok:
        raise ValueError(reason)


def _record(value, reason):
    _need(type(value) is dict, reason)
    return value


def _same(a, b):
    # JSON type identity matters: True is not an actual integer counter of 1.
    return json.dumps(a, sort_keys=True, allow_nan=False, separators=(',', ':')) == \
        json.dumps(b, sort_keys=True, allow_nan=False, separators=(',', ':'))


def _label(value):
    _need(type(value) is str and 0 < len(value) <= 256, 'bounded-native-label')
    return value


def _digest(value):
    _need(type(value) is str and len(value) == 64 and
          all(c in '0123456789abcdef' for c in value), 'canonical-native-digest')
    return value


def _ns(value, maximum=(1 << 63)-1):
    _need(type(value) is str and 0 < len(value) <= 20 and value.isascii() and value.isdigit()
          and (value == '0' or value[0] != '0'), 'canonical-native-clock')
    n = int(value)
    _need(n <= maximum, 'native-clock-range')
    return n


def _positive_generation(value):
    _need(_ns(value, (1 << 64)-1) > 0, 'positive-native-generation')


def _json_bytes(value, cap):
    _need(type(value) is bytes and 0 < len(value) <= cap, 'bounded-sealed-model-bytes')
    def pairs(items):
        result = {}
        for key, item in items:
            _need(key not in result, 'duplicate-sealed-model-key')
            result[key] = item
        return result
    def bad_number(_):
        raise ValueError('nonfinite-sealed-model-number')
    return _record(json.loads(value.decode('utf-8'), object_pairs_hook=pairs,
                              parse_constant=bad_number), 'sealed-model-object')


def _vector(value, size):
    _need(type(value) is list and len(value) == size and all(
        type(v) in (int, float) and math.isfinite(v) for v in value), 'finite-raw-pose-components')
    return list(value)


class RawAdapter:
    """One source-ordered prefix. Supplied creation/model must be independently pinned.

    No input flag claims that a cursor completed. finish() checks only this adapter's
    row count, not actual native close/footer/EOF, runtime identity or file sealing.
    """
    def __init__(self, *, native_context, registration, declaration_utf8, config_utf8, queries=601):
        _need(type(queries) is int and 1 <= queries <= 601, 'fixed-whole-source-prefix')
        self.context = copy.deepcopy(_record(native_context, 'actual-created-native-context'))
        self.registration = copy.deepcopy(_record(registration, 'actual-preframe-registration'))
        declaration = _json_bytes(declaration_utf8, 8192)
        config = _json_bytes(config_utf8, 65536)
        _need(set(declaration) == DECLARATION_KEYS and
              declaration['schema'] == 'walkthu-native-jni-model-declaration/v1', 'sealed-model-declaration-schema')
        c, r = self.context, self.registration
        _need(c.get('schema') == 'walkthu-owned-native-model-context/v1' and
              c.get('trust_boundary') == 'owned-native-process-verified-model-copies', 'actual-native-context-role')
        _need(c.get('elf_identity_scope') == 'dladdr-regular-file-image-hash-not-package-signature-or-mapped-pages-attestation'
              and c.get('processing_hash_scope') == 'caller-declared-external-processing-source-not-runtime-code-attestation',
              'native-identity-scope')
        _need(type(c.get('process_id')) is int and c['process_id'] > 0 and
              type(c.get('owner_token')) is str and len(c['owner_token']) == 32 and
              all(v in '0123456789abcdef' for v in c['owner_token']), 'actual-native-process-owner')
        for key in ('native_qualified', 'physical_accuracy', 'sensor_to_host_mapping',
                    'camera_imu_mapping_qualification', 'private_service_process_attestation', 'processing_qualification'):
            _need(c.get(key, 'MISSING') is (False if key == 'native_qualified' else None), 'no-native-physical-authority')
        _need(declaration['accel_unit'] == 'm/s2' and declaration['gyro_unit'] == 'rad/s', 'actual-declared-IMU-units')
        for key in DECLARATION_KEYS - {'schema', 'accel_unit', 'gyro_unit'}:
            _label(declaration[key])
            _need(c.get(key) == declaration[key], 'independently-sealed-model-context')
        _need(hashlib.sha256(config_utf8).hexdigest() == _digest(c['config_sha256']), 'exact-sealed-config-bytes')
        value = _record(config.get('value0'), 'actual-cereal-config-object')
        self.maximum_index = value.get('config.vio_max_iterations')
        _need(type(self.maximum_index) is int and 0 <= self.maximum_index <= 127,
              'actual-inclusive-config-budget-required')
        self.scope = {k: c[k] for k in SCOPE_KEYS if k != 'processing_sha256'}
        self.scope['processing_sha256'] = c['processing_implementation_sha256']
        for key, value in self.scope.items():
            (_digest if key.endswith('sha256') else _label)(value)
        _need(r.get('contract') == 'basalt-trial-continuity-registration-v1' and
              r.get('complete') is True and type(r.get('handle')) is int and r['handle'] > 0 and
              type(r.get('frame_sequence_at_registration')) is int and r['frame_sequence_at_registration'] == 0 and
              type(r.get('initialization_count')) is int and r['initialization_count'] == 1 and
              type(r.get('world_establishment_count')) is int and r['world_establishment_count'] == 0 and
              r.get('physical_same_world', 'MISSING') is None, 'actual-fresh-preframe-certificate')
        for key in ('engine_generation', 'source_owned_engine_generation', 'world_generation',
                    'observer_local_instance_epoch', 'diagnostic_owner_epoch'):
            _positive_generation(r.get(key))
        _need(r['world_generation'] == r['source_owned_engine_generation'], 'registered-source-world-generation')
        _need(r.get('restart_key') == c['frame_epoch']+':'+str(r['handle']) and _same(r.get('context'),
              {k: c[k] for k in ('calibration_sha256', 'config_sha256', 'image_processing_identity')}), 'registered-native-model')
        for key in ('source_clock', 'clock_epoch', 'frame_epoch'):
            _need(r.get(key) == c[key], 'registered-native-source-scope')
        self.queries, self.index, self.retired = queries, 0, False
        self.prior_target = self.prior_emission = self.prior_receipt = self.prior_consumed = None
        self.captures = set()

    def _certificate(self, d, target, consumed):
        q = d.get('solver_continuity')
        if q is None:
            return None, False
        q = _record(q, 'actual-current-certificate')
        c, r = self.context, self.registration
        _need(_same(q.get('registration'), r), 'current-certificate-registration')
        _need(q.get('contract') == 'basalt-trial-continuity-v1' and
              q.get('phase') == 'sealed-post-optimize-and-marginalize-emission' and
              type(q.get('source_emission_revision')) is int and q['source_emission_revision'] == 0 and
              q.get('target_ns') == target and _ns(q.get('frame_sequence')) == self.index+1 and
              q.get('consumed_raw_imu_ns') == consumed, 'current-certificate-target-sequence-consumption')
        for key in ('handle', 'observer_local_instance_epoch', 'diagnostic_owner_epoch',
                    'engine_generation', 'source_owned_engine_generation'):
            _need(_same(q.get(key), r[key]), 'current-certificate-owned-generation')
        if 'world_generation' in q:
            _need(q['world_generation'] == r['world_generation'], 'current-certificate-world-generation')
        for key in ('source_clock', 'clock_epoch', 'frame_epoch'):
            _need(q.get(key) == c[key], 'current-certificate-source-scope')
        init, world, complete = q.get('initialization_count'), q.get('world_establishment_count'), q.get('complete')
        _need(complete is None or type(complete) is bool, 'explicit-certificate-completeness')
        for value in (init, world):
            _need(value is None or type(value) is int and 0 <= value <= 1, 'no-native-reinitialization-or-world-reset')
        if init is None or world is None or complete is None:
            return None, False
        initialized = init == 1 and world == 1
        _need(not complete or initialized, 'contradictory-complete-initialization-certificate')
        return initialized, complete and initialized

    def _policy(self, decision):
        p = _record(decision, 'actual-saved-policy-decision')
        _need(set(p) == {'index', 'witnessSha256', 'policy', 'strictState', 'strictReason',
                        'modelState', 'modelReason', 'eligible', 'candidate', 'retireRequired',
                        'nativeQualified', 'physicalAccuracy'}, 'exact-saved-policy-fields')
        _need(type(p.get('index')) is int and p['index'] == self.index and
              p.get('nativeQualified') is False and p.get('physicalAccuracy', 'MISSING') is None and
              type(p.get('eligible')) is bool and type(p.get('retireRequired')) is bool,
              'current-policy-index-and-authority')
        _digest(p.get('witnessSha256'))
        for key in ('strictState', 'strictReason', 'modelState', 'modelReason'):
            _label(p.get(key))
        if p.get('policy') == 'retired':
            _need(self.retired and p['eligible'] is False and p['candidate'] is None and
                  p['retireRequired'] is True, 'actual-sticky-retired-policy-row')
            return 'retired', p['strictReason']
        _need(p.get('policy') == 'evaluated' and not self.retired, 'no-policy-reactivation')
        if p['retireRequired']:
            self.retired = True
            return 'lost', p['strictReason'] if p['strictState'] == 'lost' else p['modelReason']
        _need(p['strictState'] in ('waiting', 'conditional'), 'actual-strict-state-without-retirement')
        return p['strictState'], p['strictReason']

    def adapt(self, raw):
        _need(type(raw) is dict and set(raw) == RAW_KEYS and self.index < self.queries and
              type(raw['index']) is int and raw['index'] == self.index, 'whole-contiguous-raw-source-cohort')
        # copy before returning any aliased raw array, and reject non-JSON nonfinite facts.
        json.dumps(raw, allow_nan=False)
        d = _record(raw['diagnosticOutput'], 'actual-raw-diagnostic')
        _need(_same(raw['nativeContext'], self.context) and _same(d.get('native_context'), self.context)
              and _same(raw['registration'], self.registration), 'raw-current-native-model-and-registration')
        target, capture, consumed = d.get('target_ns'), d.get('capture_id'), d.get('consumed_imu_ns')
        t, con = _ns(target), _ns(consumed)
        _label(capture)
        _need(capture not in self.captures, 'no-raw-capture-reuse')
        emission, receipt = _ns(d.get('emission_steady_ns')), _ns(d.get('receipt_steady_ns'))
        _need(t > 0 and t < con <= t+10_000_000 and receipt >= emission, 'actual-raw-native-clocks')
        if self.prior_target is not None:
            _need(self.prior_target < t <= self.prior_target+250_000_000 and con > self.prior_consumed and
                  emission >= self.prior_emission and receipt >= self.prior_receipt, 'chronological-native-source-prefix')
        for key in ('source_clock', 'clock_epoch', 'frame_epoch'):
            _need(d.get(key) == self.context[key], 'actual-raw-diagnostic-source-scope')
        _need(type(d.get('revision')) is int and d['revision'] == 0 and
              d.get('native_qualified_position') is False and d.get('synthetic_support_eligible') is False and
              d.get('sensor_to_host_mapping', 'MISSING') is None and
              d.get('physical_up_qualification', 'MISSING') is None, 'raw-diagnostic-authority')
        _need(d.get('frame') == 'Basalt-local-world-from-IMU-body-T_world_imu' and
              d.get('units') == 'm', 'actual-raw-IMU-body-world-metres')
        _need(_ns(d.get('maximum_consumed_imu_gap_ns')) <= 20_000_000, 'actual-raw-consumed-IMU-gap')
        initialized, certificate = self._certificate(d, target, consumed)
        observer = d.get('source_support_observer')
        fault_free = False
        if observer is not None:
            o = _record(observer, 'actual-current-observer')
            _need(o.get('local_instance_epoch') == self.registration['observer_local_instance_epoch'] and
                  _same(o.get('reactor_handle'), self.registration['handle']), 'actual-registered-current-observer')
            for key in ('source_clock', 'clock_epoch', 'frame_epoch'):
                _need(o.get(key) == self.context[key], 'actual-observer-source-scope')
            _need(o.get('target_ns') == target and o.get('consumed_raw_imu_ns') == consumed,
                  'actual-observer-target-consumption')
            fault_free = (type(o.get('abi_version')) is int and o['abi_version'] == 1 and
                          o.get('qualification') == 'diagnostic-only' and o.get('native_qualified_position') is False and
                          o.get('available') is True and o.get('metadata_complete') is True and
                          o.get('invalid_event') is False and all(type(o.get(k)) is int and o[k] == 0 for k in _solver.FAULTS))
        finite = d.get('finite')
        _need(finite is None or type(finite) is bool, 'explicit-finite-or-unknown')
        validated = certificate and fault_free and finite is True and d.get('source_valid') is True
        position = quaternion = None
        if finite is True:
            pos, quat = _vector(d.get('position'), 3), _vector(d.get('quaternion_wxyz'), 4)
            _need(abs(math.sqrt(sum(v*v for v in quat))-1) <= .001, 'unit-raw-diagnostic-quaternion')
            if validated:
                position, quaternion = pos, quat
        policy, reason = self._policy(raw['policyDecision'])
        result = {'index': self.index, 'source_camera_index': self.index, 'source_ns': target,
            'position': position, 'quaternion_wxyz': quaternion, 'initialized': initialized,
            'source_pose_validated': bool(validated), 'solver_class': _solver.classify(d, self.maximum_index)['category'],
            'policy_state': policy, 'policy_reason': reason, 'scope': dict(self.scope),
            'source_emission_ns': d['emission_steady_ns'], 'source_receipt_ns': d['receipt_steady_ns'],
            'source_consumed_ns': consumed}
        self.prior_target, self.prior_consumed = t, con
        self.prior_emission, self.prior_receipt = emission, receipt
        self.captures.add(capture)
        self.index += 1
        return result

    def finish(self):
        _need(self.index == self.queries, 'missing-fixed-raw-source-queries')
        return {'rows': self.index, 'scope': dict(self.scope), 'configuredMaximumIndex': self.maximum_index,
                'adapterCountComplete': True, 'nativeRetirementVerified': None,
                'rawCursorCompletionVerified': None, 'runtimeVerified': None, 'candidateAuthority': False}


def adapt_rows(rows, *, native_context, registration, declaration_utf8, config_utf8, queries=601):
    adapter = RawAdapter(native_context=native_context, registration=registration,
                         declaration_utf8=declaration_utf8, config_utf8=config_utf8, queries=queries)
    result = [adapter.adapt(row) for row in rows]
    adapter.finish()
    return result
