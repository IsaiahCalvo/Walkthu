"""Explicit native-rate identity versus derived-public-retention activity paths."""
from admission import TimeBinActivityAdmission
from retention import PastOnly20HzRetention


class MotionActivityAdmissionPipeline:
    def __init__(self, rate_hz, derived_from_50hz=False):
        if type(derived_from_50hz) is not bool or (derived_from_50hz and rate_hz != 20):
            raise ValueError('Only the declared20Hz public retention path is supported')
        self.candidate = TimeBinActivityAdmission(rate_hz)
        self.retention = PastOnly20HzRetention() if derived_from_50hz else None

    def accept(self, event):
        if self.retention is None:
            return {'cue': self.candidate.accept(event), 'adapter_reset': None,
                    'selection_kind': 'identity-native-or-distributed-clock'}
        value = self.retention.accept(event)
        cue = None
        if value['reset_reason']:
            cue = self.candidate.reset_external(value['reset_reason'])
        if value['selected'] is not None:
            cue = self.candidate.accept(value['selected'])
        return {'cue': cue, 'adapter_reset': value['reset_reason'],
                'selection_kind': 'derived20Hz-past-only-retention-not-native-acquisition'}
