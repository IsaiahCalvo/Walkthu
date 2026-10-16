"""Original bounded activity cue in source-clock time; never movement authority."""
from collections import deque
import copy
import math

BIN_NS = 100_000_000
WINDOW_BINS = 40
PROFILE = {20: (30_000_000, 70_000_000, 100_000_000, 64, 96),
           50: (12_000_000, 28_000_000, 40_000_000, 160, 240)}
CLOCK_KINDS = {'distributed-recording', 'native-source'}
MAX_CONTEXTS = 8


def exact_ns(value):
    if (type(value) is not str or not value.isascii() or not value.isdecimal()
            or len(value) > 19 or (len(value) > 1 and value[0] == '0')):
        raise ValueError('invalid_source_timestamp')
    result = int(value)
    if not 0 <= result <= 2**63 - 1:
        raise ValueError('invalid_source_timestamp')
    return result


def finite(value):
    return type(value) in {int, float} and math.isfinite(value)


def clock_contract(event):
    if type(event) is not dict:
        raise ValueError('invalid_event')
    keys = ('source_clock', 'frame_id', 'epoch', 'adapter_epoch', 'clock_kind')
    if any(type(event.get(k)) is not str or not event[k].strip() or len(event[k]) > 128 for k in keys):
        raise ValueError('invalid_source_scope')
    index = event.get('sample_index')
    if type(index) is not int or not 0 <= index <= 2**63 - 1:
        raise ValueError('invalid_source_index')
    stamp = exact_ns(event.get('timestamp_ns'))
    raw = event.get('raw_timestamp')
    if raw is not None and (type(raw) is not str or len(raw) > 64):
        raise ValueError('invalid_raw_timestamp')
    available = event.get('source_domain_available_ns')
    available_value = exact_ns(available) if available is not None else None
    target = event.get('derived_schedule_target_ns')
    target_value = exact_ns(target) if target is not None else None
    if available_value is not None and available_value < stamp:
        raise ValueError('invalid_source_availability')
    if target_value is not None and (available_value is None or not stamp <= target_value <= available_value):
        raise ValueError('invalid_derived_schedule')
    if event.get('source_to_session_mapping') is not None:
        raise ValueError('unsupported_session_mapping')
    clean = {k: event[k] for k in keys}
    clean.update(sample_index=index, timestamp_ns=event['timestamp_ns'], raw_timestamp=raw,
                 source_domain_available_ns=available, derived_schedule_target_ns=target,
                 source_to_session_mapping=None, acceleration_unit=(event.get('acceleration_unit') if type(event.get('acceleration_unit')) is str and len(event['acceleration_unit']) <= 32 else None),
                 gravity_included=(event.get('gravity_included') if type(event.get('gravity_included')) is bool else None))
    return clean, stamp, tuple(clean[k] for k in keys)


def acceleration(event, clean):
    if clean['clock_kind'] not in CLOCK_KINDS:
        raise ValueError('unqualified_source_clock')
    if clean['acceleration_unit'] != 'g' or clean['gravity_included'] is not True:
        raise ValueError('unqualified_units_or_gravity')
    xyz = event.get('acceleration_g')
    if type(xyz) not in {list, tuple} or len(xyz) != 3:
        raise ValueError('missing_acceleration')
    try:
        if not all(finite(value) for value in xyz):
            raise ValueError('missing_acceleration')
        value = math.hypot(*xyz)
        if not math.isfinite(value):
            raise ValueError('numeric_overflow')
    except OverflowError as error:
        raise ValueError('numeric_overflow') from error
    return value, [*xyz]


class TimeBinActivityAdmission:
    def __init__(self, rate_hz):
        if type(rate_hz) is not int or rate_hz not in PROFILE:
            raise ValueError('Only frozen20/50Hz profiles are supported')
        self.rate_hz = rate_hz
        self.watermarks = {}
        self.context = None
        self.sealed = False
        self.segment = 0
        self.blocks = deque(maxlen=WINDOW_BINS)
        self.pending = []
        self.first = self.last = None
        self.anchor = self.last_ns = None
        self.bin_index = 0
        self.output = self._unknown('startup')

    def _unknown(self, reason, source=None):
        return {'state': 'unknown', 'reason': reason, 'deviation_g': None,
                'periodicity': None, 'lag_bins': None, 'walking_heading_rad': None,
                'position_m': None, 'floor': None, 'physical_stationary_proof': None,
                'native_hardware_qualification': None, 'source_to_session_mapping': None,
                'query_source_provenance': copy.deepcopy(source), 'last_used_source_provenance': None,
                'first_used_source_provenance': None,
                'query_kind': 'reset', 'query_bin_end_ns': None,
                'window_start_ns': None, 'window_end_ns': None, 'window_samples': 0,
                'profile_rate_hz': self.rate_hz, 'source_segment': self.segment,
                'protocol_id': 'causal-time-bin-admission-v1',
                'evidence_tier': 'provisional-periodic-magnitude-not-locomotion-proof'}

    def _clear(self, reason, source=None):
        self.blocks.clear()
        self.pending.clear()
        self.first = self.last = None
        self.anchor = self.last_ns = None
        self.segment += 1
        self.output = self._unknown(reason, source)

    def reset_external(self, reason):
        self._clear(reason)
        return self.estimate()

    def _seed(self, clean, stamp, context, magnitude):
        self.context = context
        self.anchor = self.last_ns = stamp
        self.bin_index = 0
        self.pending = [magnitude]
        self.first = self.last = copy.deepcopy(clean)

    def estimate(self):
        return copy.deepcopy(self.output)

    def _evaluate(self, clean, edge):
        result = self._unknown('insufficient_past_window', clean)
        count = sum(block['samples'] for block in self.blocks)
        result.update(query_kind='completed_bin', query_bin_end_ns=str(edge), window_samples=count,
                      last_used_source_provenance=copy.deepcopy(self.blocks[-1]['last']),
                      first_used_source_provenance=copy.deepcopy(self.blocks[0]['first']))
        if len(self.blocks) < WINDOW_BINS:
            return result
        result.update(window_start_ns=str(edge - WINDOW_BINS * BIN_NS), window_end_ns=str(edge),
                      window_samples=count, last_used_source_provenance=copy.deepcopy(self.blocks[-1]['last']),
                      first_used_source_provenance=copy.deepcopy(self.blocks[0]['first']))
        if not PROFILE[self.rate_hz][3] <= count <= PROFILE[self.rate_hz][4]:
            result['reason'] = 'observed_window_cadence_mismatch'
            return result
        values = [block['mean'] for block in self.blocks]
        mean = math.fsum(values) / WINDOW_BINS
        centered = [value - mean for value in values]
        deviation = math.sqrt(math.fsum(value * value for value in centered) / WINDOW_BINS)
        correlations = []
        for lag in range(3, 11):
            a, b = centered[lag:], centered[:-lag]
            denominator = math.sqrt(math.fsum(v*v for v in a) * math.fsum(v*v for v in b))
            value = math.fsum(x*y for x, y in zip(a, b)) / denominator if denominator else 0.0
            if not all(math.isfinite(v) for v in [denominator, value]):
                raise OverflowError
            correlations.append((max(-1.0, min(1.0, value)), lag))
        periodicity, lag = max(correlations, key=lambda pair: pair[0])
        if not all(math.isfinite(v) for v in [mean, deviation, periodicity]):
            raise OverflowError
        result.update(deviation_g=deviation, periodicity=periodicity, lag_bins=lag, reason='ambiguous_motion')
        if deviation <= .015:
            result.update(state='stationary_candidate', reason='low_magnitude_variation')
        elif deviation >= .04 and periodicity >= .50:
            result.update(state='locomotion_candidate', reason='periodic_dynamic_magnitude')
        return result

    def accept(self, event):
        """At most one completed-bin query; malformed/gap states emit unknown immediately."""
        try:
            clean, stamp, context = clock_contract(event)
        except ValueError as error:
            self._clear(str(error))
            return self.estimate()
        if self.sealed:
            self._clear('context_capacity_requires_fresh_candidate', clean)
            return self.estimate()
        # Adapter continuity epochs reset windows, not the original raw-clock watermark.
        raw_context = context[:3] + context[4:]
        previous = self.watermarks.get(raw_context)
        if previous is not None and (stamp <= previous[0] or clean['sample_index'] <= previous[1]):
            self._clear('nonincreasing_source_time_or_index', clean)
            return self.estimate()
        if raw_context not in self.watermarks and len(self.watermarks) >= MAX_CONTEXTS:
            self.sealed = True
            self._clear('context_capacity_requires_fresh_candidate', clean)
            return self.estimate()
        # Observed valid clocks survive invalid acceleration/units; replay cannot rewind them.
        self.watermarks[raw_context] = stamp, clean['sample_index']
        try:
            magnitude, _ = acceleration(event, clean)
        except ValueError as error:
            self._clear(str(error), clean)
            return self.estimate()
        if context != self.context or self.anchor is None:
            self._clear('new_source_context' if context != self.context else 'fresh_window', clean)
            self._seed(clean, stamp, context, magnitude)
            return self.estimate()
        delta = stamp - self.last_ns
        lower, upper, gap, _, _ = PROFILE[self.rate_hz]
        reason = 'source_gap' if delta > gap else ('source_cadence_mismatch' if not lower <= delta <= upper else None)
        if reason:
            self._clear(reason, clean)
            self._seed(clean, stamp, context, magnitude)
            return self.estimate()
        current = (stamp - self.anchor) // BIN_NS
        if current > self.bin_index + 1 or current < self.bin_index:
            self._clear('empty_or_skipped_time_bin', clean)
            self._seed(clean, stamp, context, magnitude)
            return self.estimate()
        result = None
        try:
            if current == self.bin_index + 1:
                if not self.pending:
                    raise ValueError('empty_or_skipped_time_bin')
                block = math.fsum(self.pending) / len(self.pending)
                if not math.isfinite(block):
                    raise OverflowError
                self.blocks.append({'mean': block, 'samples': len(self.pending),
                                    'first': self.first, 'last': self.last})
                edge = self.anchor + current * BIN_NS
                self.output = self._evaluate(clean, edge)
                result = self.estimate()
                self.pending = []
                self.first = None
                self.bin_index = current
            if len(self.pending) >= 10:
                raise ValueError('bin_capacity')
            self.pending.append(magnitude)
            self.first = self.first or copy.deepcopy(clean)
            self.last = copy.deepcopy(clean)
            self.last_ns = stamp
        except (OverflowError, ZeroDivisionError):
            self._clear('numeric_overflow', clean)
            self._seed(clean, stamp, context, magnitude)
            return self.estimate()
        except ValueError as error:
            self._clear(str(error), clean)
            self._seed(clean, stamp, context, magnitude)
            return self.estimate()
        return result
