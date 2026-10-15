"""Causal IPIN logger-contract adapter; strict mode never assumes binary identity.

The explicitly selected hypothesis mode qualifies an analytic transform ONLY
inside its named model frame. It does not qualify a physical device or heading.
"""
from collections import deque
from dataclasses import dataclass
import math

G = 9.80665


def finite(value):
    try:
        return type(value) in (int, float) and math.isfinite(value)
    except OverflowError:
        return False


def logger_rotation(pitch_deg, roll_deg, yaw_deg):
    """Device -> ENU for logger Euler signs: Rz(yaw) Rx(pitch) Ry(roll)."""
    if not all(finite(v) for v in (pitch_deg, roll_deg, yaw_deg)):
        raise ValueError('Euler angles must be finite degrees')
    p, r, y = map(math.radians, (pitch_deg, roll_deg, yaw_deg))
    cp, sp, cr, sr, cy, sy = math.cos(p), math.sin(p), math.cos(r), math.sin(r), math.cos(y), math.sin(y)
    return ((cy*cr-sy*sp*sr, -sy*cp, cy*sr+sy*sp*cr),
            (sy*cr+cy*sp*sr, cy*cp, sy*sr-cy*sp*cr),
            (-cp*sr, sp, cp*cr))


def rotate(matrix, vector):
    if len(vector) != 3 or not all(finite(v) for v in vector):
        raise ValueError('Acceleration must be finite SI XYZ')
    out = tuple(math.fsum(a*b for a, b in zip(row, vector)) for row in matrix)
    if not all(finite(v) for v in out):
        raise ValueError('Rotated acceleration overflow')
    return out


@dataclass(frozen=True)
class Attitude:
    native_s: float
    receipt_s: float
    pitch_deg: float
    roll_deg: float
    yaw_deg: float
    sample_id: str
    clock_id: str = 'assumed-android-sensor-event-seconds'
    frame_id: str = 'assumed-get-sensor-data-device'
    epoch: str = 'recording-1'


@dataclass(frozen=True)
class Acceleration:
    native_s: float
    receipt_s: float
    xyz_mps2: tuple
    sample_id: str
    clock_id: str = 'assumed-android-sensor-event-seconds'
    frame_id: str = 'assumed-get-sensor-data-device'
    epoch: str = 'recording-1'


class AxisInputAdapter:
    def __init__(self, mode='strict', max_attitude_age_s=0.1, buffer_size=256):
        if mode not in ('strict', 'documented-hypothesis'):
            raise ValueError('Explicit known qualification mode required')
        if not finite(max_attitude_age_s) or max_attitude_age_s <= 0:
            raise ValueError('Positive finite native attitude age required')
        if type(buffer_size) is not int or buffer_size < 1:
            raise ValueError('Positive integer buffer size required')
        self.mode, self.max_age = mode, max_attitude_age_s
        self.attitudes = deque(maxlen=buffer_size)
        self.last_receipt = -math.inf
        self.last_acceleration = None
        self.last_attitude = None

    @staticmethod
    def key(event):
        return event.clock_id, event.frame_id, event.epoch

    def _base(self, event):
        if not (finite(event.native_s) and finite(event.receipt_s)
                and event.native_s >= 0 and event.receipt_s >= 0
                and finite(event.native_s*1000) and finite(event.receipt_s*1000)):
            return 'invalid_timestamp'
        if not all(isinstance(v, str) and v for v in (*self.key(event), event.sample_id)):
            return 'missing_provenance'
        if event.receipt_s < self.last_receipt:
            return 'out_of_order_receipt'
        self.last_receipt = event.receipt_s
        return None

    def accept_attitude(self, event):
        def rejected(reason):
            self.attitudes.clear()
            return reason
        reason = self._base(event)
        if reason:
            return rejected(reason)
        if not all(finite(v) for v in (event.pitch_deg, event.roll_deg, event.yaw_deg)):
            return rejected('invalid_euler')
        if abs(event.pitch_deg) > 90 or abs(event.roll_deg) > 180 or abs(event.yaw_deg) > 180:
            return rejected('outside_logger_canonical_range')
        if self.last_attitude is not None:
            last = self.last_attitude
            if self.key(last) != self.key(event):
                self.attitudes.clear()
            elif event.native_s <= last.native_s:
                return rejected('nonincreasing_attitude_native_time')
        self.attitudes.append(event)
        self.last_attitude = event
        return 'buffered'

    def accept_acceleration(self, event):
        def unavailable(reason):
            return {'status': 'unavailable', 'reason': reason, 'packet': None,
                    'physical_qualification_verified': False}
        reason = self._base(event)
        if reason:
            return unavailable(reason)
        if not isinstance(event.xyz_mps2, (tuple, list)) or len(event.xyz_mps2) != 3 or not all(finite(v) for v in event.xyz_mps2):
            return unavailable('invalid_acceleration')
        if (self.last_acceleration is not None
                and self.key(self.last_acceleration) == self.key(event)
                and event.native_s <= self.last_acceleration.native_s):
            return unavailable('nonincreasing_acceleration_native_time')
        self.last_acceleration = event
        if self.mode == 'strict':
            return unavailable('logger_binary_and_physical_frame_not_verified')
        past = [a for a in self.attitudes if self.key(a) == self.key(event)
                and a.native_s <= event.native_s and a.receipt_s <= event.receipt_s]
        if not past:
            return unavailable('no_already_received_past_native_attitude')
        attitude = past[-1]
        age = event.native_s-attitude.native_s
        if age > self.max_age:
            return unavailable('stale_native_attitude')
        if abs(math.cos(math.radians(attitude.pitch_deg))) < 1e-3:
            return unavailable('near_euler_gimbal_lock')
        try:
            world = rotate(logger_rotation(attitude.pitch_deg, attitude.roll_deg, attitude.yaw_deg), event.xyz_mps2)
            linear = (world[0], world[1], world[2]-G)
            if not all(finite(v) for v in linear):
                return unavailable('numeric_overflow')
        except (ValueError, OverflowError):
            return unavailable('numeric_overflow')
        return {
            'status': 'conditional_documented_logger_contract',
            'reason': 'analytic transform under an explicit unverified provider hypothesis',
            'physical_qualification_verified': False,
            'attitude_native_age_s': age,
            'attitude_sample_id': attitude.sample_id,
            'world_acceleration_including_gravity_mps2': world,
            'linear_world_acceleration_mps2': linear,
            'packet': {
                'source_ms': event.native_s*1000, 'received_ms': event.receipt_s*1000,
                'source_clock': event.clock_id,
                'frame_id': 'hypothesis-get-sensor-data-ENU-not-registered-to-plan',
                'epoch': f'{event.frame_id}:{event.epoch}', 'tracking': 'tracking',
                'frame_qualified': True, 'gravity_removed': True,
                'qualification_tier': 'conditional_analytic_model_not_verified_device',
                'linear_acceleration_world_xy_mps2': list(linear[:2]),
                'source_sample_id': event.sample_id, 'attitude_sample_id': attitude.sample_id,
            },
        }
