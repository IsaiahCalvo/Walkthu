"""Causal retained20Hz public regression adapter. Original source times never move."""
import copy
from admission import clock_contract, acceleration, MAX_CONTEXTS

PERIOD_NS = 50_000_000
MAX_AGE_NS = 20_000_000
RAW_GAP_NS = 40_000_000


class PastOnly20HzRetention:
    def __init__(self):
        self.watermarks = {}
        self.context = None
        self.previous = None
        self.target = None
        self.segment = 0
        self.sealed = False

    def _reset(self):
        self.previous = None
        self.target = None
        self.segment += 1

    def _selected(self, event, target, available):
        result = copy.deepcopy(event)
        result.update(adapter_epoch='retained20-' + str(self.segment),
                      derived_schedule_target_ns=str(target), source_domain_available_ns=str(available))
        return result

    def _seed(self, event, stamp, context, reason):
        self._reset()
        if stamp > 2**63 - 1 - PERIOD_NS:
            return {'selected': None, 'reset_reason': 'source_timestamp_capacity'}
        self.context = context
        self.previous = copy.deepcopy(event)
        self.target = stamp + PERIOD_NS
        return {'selected': self._selected(event, stamp, stamp), 'reset_reason': reason}

    def accept(self, event):
        try:
            clean, stamp, context = clock_contract(event)
        except ValueError as error:
            self._reset()
            return {'selected': None, 'reset_reason': str(error)}
        if self.sealed:
            return {'selected': None, 'reset_reason': 'context_capacity_requires_fresh_adapter'}
        raw_context = context[:3] + context[4:]
        previous = self.watermarks.get(raw_context)
        if previous is not None and (stamp <= previous[0] or clean['sample_index'] <= previous[1]):
            self._reset()
            return {'selected': None, 'reset_reason': 'nonincreasing_source_time_or_index'}
        if raw_context not in self.watermarks and len(self.watermarks) >= MAX_CONTEXTS:
            self.sealed = True
            self._reset()
            return {'selected': None, 'reset_reason': 'context_capacity_requires_fresh_adapter'}
        self.watermarks[raw_context] = stamp, clean['sample_index']
        try:
            _, xyz = acceleration(event, clean)
        except ValueError as error:
            self._reset()
            return {'selected': None, 'reset_reason': str(error)}
        clean['acceleration_g'] = xyz
        if context != self.context or self.previous is None:
            return self._seed(clean, stamp, context, 'new_source_or_adapter_segment')
        old_stamp = int(self.previous['timestamp_ns'])
        if stamp - old_stamp > RAW_GAP_NS or clean['sample_index'] != self.previous['sample_index'] + 1:
            return self._seed(clean, stamp, context, 'raw_source_gap')
        if stamp < self.target:
            self.previous = copy.deepcopy(clean)
            return {'selected': None, 'reset_reason': None}
        if stamp >= self.target + PERIOD_NS:
            return self._seed(clean, stamp, context, 'unbounded_catch_up_rejected')
        chosen = clean if stamp == self.target else self.previous
        chosen_stamp = int(chosen['timestamp_ns'])
        if not 0 <= self.target - chosen_stamp <= MAX_AGE_NS:
            return self._seed(clean, stamp, context, 'no_fresh_past_sample')
        if self.target > 2**63 - 1 - PERIOD_NS:
            self._reset()
            return {'selected': None, 'reset_reason': 'source_timestamp_capacity'}
        selected = self._selected(chosen, self.target, stamp)
        self.previous = copy.deepcopy(clean)
        self.target += PERIOD_NS
        return {'selected': selected, 'reset_reason': None}
