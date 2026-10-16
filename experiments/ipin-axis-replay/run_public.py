"""Real public axis diagnostics; no position/floor references enter the model."""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import statistics
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'experiments' / 'indoor-replay'))
sys.path.insert(0, str(ROOT / 'experiments' / 'carry-heading'))
from loaders import load_ipin
from axis_candidate import HorizontalAxisCandidate
from adapter import Acceleration, Attitude, AxisInputAdapter, finite

MD5 = 'e2d7c6101e9565d857abf228d52c93f4'


def distribution(values):
    if not values:
        return None
    ordered = sorted(values)
    def quantile(f):
        position = (len(ordered)-1)*f
        lo = int(position)
        return ordered[lo]+(ordered[math.ceil(position)]-ordered[lo])*(position-lo)
    return {'count': len(values), 'min': ordered[0], 'median': quantile(.5),
            'p95': quantile(.95), 'max': ordered[-1], 'mean': statistics.fmean(values)}


def replay(events, axis_factory=HorizontalAxisCandidate, on_query=None):
    """Replay the same causal inputs, optionally observing each fixed-time query.

    The observer is for derived comparison diagnostics only; no references or
    observer feedback enter an estimator. The default baseline is unchanged.
    """
    adapters = {mode: AxisInputAdapter(mode) for mode in ('strict', 'documented-hypothesis')}
    axis = axis_factory()
    attitude_statuses, acceleration_statuses, axis_states = Counter(), Counter(), Counter()
    strict_statuses = Counter()
    ages, world_vertical, world_horizontal, raw_horizontal, changes, anisotropy = [], [], [], [], [], []
    last_query, previous_axis, previous_acc_native, previous_receipt = None, None, None, -math.inf
    source_gaps, source_gap_seconds, queries, hypotheses, invalid_query_times, native_order_failures = 0, 0., 0, 0, 0, 0
    for event in events:
        if not math.isfinite(event.t) or event.t < previous_receipt:
            raise ValueError('Finite nondecreasing receipt order required')
        previous_receipt = event.t
        if event.kind == 'orientation':
            if not event.raw or len(event.raw) < 6:
                raise ValueError('Original documented AHRS fields required')
            a = Attitude(event.native_time, event.t, *map(float, event.raw[3:6]), event.event_id)
            for mode, adapter in adapters.items():
                state = adapter.accept_attitude(a)
                if mode == 'documented-hypothesis':
                    attitude_statuses[state] += 1
        elif event.kind == 'acceleration':
            a = Acceleration(event.native_time, event.t,
                             tuple(event.values[k] for k in ('x', 'y', 'z')), event.event_id)
            strict = adapters['strict'].accept_acceleration(a)
            strict_statuses[strict['reason']] += 1
            result = adapters['documented-hypothesis'].accept_acceleration(a)
            acceleration_statuses[result['reason']] += 1
            if not finite(a.native_s) or result['reason'] in ('invalid_timestamp', 'nonincreasing_acceleration_native_time'):
                axis = axis_factory()
                previous_axis, last_query = None, None
                invalid_query_times += 1
                native_order_failures += int(result['reason'] == 'nonincreasing_acceleration_native_time')
                continue
            if finite(a.native_s) and previous_acc_native is not None and a.native_s-previous_acc_native > .5:
                source_gaps += 1
                source_gap_seconds += a.native_s-previous_acc_native
            previous_acc_native = a.native_s if finite(a.native_s) else None
            if result['packet'] is None:
                # A failed adapter segment cannot silently retain a previous axis.
                axis = axis_factory()
                previous_axis = None
            else:
                packet = result['packet']
                axis.accept(packet)
                ages.append(result['attitude_native_age_s'])
                world_vertical.append(result['world_acceleration_including_gravity_mps2'][2])
                world_horizontal.append(math.hypot(*result['linear_world_acceleration_mps2'][:2]))
                raw_horizontal.append(math.hypot(*a.xyz_mps2[:2]))
            if not finite(a.native_s):
                invalid_query_times += 1
                continue
            if last_query is None or a.native_s-last_query >= .25:
                last_query = a.native_s
                queries += 1
                if result['packet'] is None:
                    axis_states['unavailable_adapter'] += 1
                    if on_query is not None:
                        on_query(None)
                    continue
                packet = result['packet']
                estimate = axis.estimate(packet['source_ms'], packet['source_clock'], packet['received_ms'])
                axis_states[estimate['reason']] += 1
                if estimate['axis_hypotheses_rad'] is None:
                    previous_axis = None
                else:
                    hypotheses += 1
                    theta = estimate['axis_hypotheses_rad'][0]
                    if previous_axis is not None:
                        changes.append(abs(math.degrees((theta-previous_axis+math.pi/2)%math.pi-math.pi/2)))
                    previous_axis = theta
                    anisotropy.append(estimate['anisotropy'])
                if estimate['walking_heading_rad'] is not None or estimate['position_m'] is not None:
                    raise AssertionError('Axis experiment must not invent heading or position')
                if on_query is not None:
                    on_query(estimate)
    return {'attitude_statuses': dict(attitude_statuses),
            'conditional_acceleration_statuses': dict(acceleration_statuses),
            'strict_acceleration_statuses': dict(strict_statuses),
            'conditional_axis_queries_at_observations': queries,
            'conditional_axis_states': dict(axis_states),
            'conditional_queries_with_two_axes': hypotheses,
            'conditional_two_axis_fraction_of_queries': hypotheses/queries if queries else None,
            'strict_axis_outputs': 0, 'signed_walking_heading_outputs': 0, 'position_outputs': 0,
            'native_acceleration_gaps_over_500ms': source_gaps, 'total_native_gap_span_s': source_gap_seconds,
            'invalid_native_query_timestamps': invalid_query_times,
            'nonincreasing_native_query_observations': native_order_failures,
            'attitude_native_age_s': distribution(ages),
            'conditional_world_vertical_acceleration_mps2': distribution(world_vertical),
            'conditional_world_horizontal_magnitude_mps2': distribution(world_horizontal),
            'unrotated_device_horizontal_magnitude_negative_control_mps2': distribution(raw_horizontal),
            'consecutive_available_axis_change_degrees_modulo_180': distribution(changes),
            'conditional_anisotropy': distribution(anisotropy)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin', required=True, type=Path)
    parser.add_argument('--output', type=Path, default=Path('/tmp/walkthu-ipin-axis.json'))
    args = parser.parse_args()
    digest = hashlib.md5()
    with args.ipin.open('rb') as stream:
        for block in iter(lambda: stream.read(1024*1024), b''):
            digest.update(block)
    if digest.hexdigest() != MD5:
        raise ValueError('Organizer archive checksum mismatch')
    profile_path = Path(__file__).with_name('source-profile.json')
    result = {'evidence_class': 'real_public_observations_under_explicit_documented_logger_hypothesis',
              'source_profile_sha256': hashlib.sha256(profile_path.read_bytes()).hexdigest(),
              'archive_md5': MD5, 'parameters': {'attitude_native_max_age_s': .1,
               'minimum_abs_cos_pitch': .001, 'axis_window_ms': 2000, 'minimum_samples': 20,
               'minimum_rms_mps2': .1, 'minimum_anisotropy': .8, 'query_stride_at_observed_native_samples_s': .25},
              'limits': ['No reference coordinates, labels or future readings enter replay',
                        'Strict mode stays unavailable; binary/physical frame qualification is not claimed',
                        'Explicit conditional mode uses a source-consistent analytic logger profile',
                        'Source native AHRS/ACCE clock sharing is a documented provider hypothesis',
                        'Receipt and native epochs are not equated; no latency fit or correction',
                        'PCA axes remain antipodal; hand motion and walking can alias',
                        'Availability is at observed sample queries, not continuous time or accuracy',
                        'No source calibration, hardware cold-start or new-building qualification'], 'trials': {}}
    for trial in ('03', '04'):
        member = f'IPIN2025_T3_ScoringTrial{trial}'+('sorted.txt' if trial == '04' else '.txt')
        # Do not even load held-out CSV labels for this estimator diagnostic.
        recording = load_ipin(args.ipin, member)
        if recording.references:
            raise AssertionError('Unexpected inline references in scoring sensor log')
        result['trials'][trial] = {'raw_log_sha256': recording.metadata['sha256'],
                                   'observations': len(recording.events), 'diagnostic': replay(recording.events)}
        print(f'Axis diagnostic trial {trial} complete', flush=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(f'Derived output: {args.output}')


if __name__ == '__main__':
    main()
