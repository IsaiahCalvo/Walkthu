"""Causal public-data candidates, followed by separate held-out scoring.

No coordinates, floor truth or future radio readings enter candidate generation.
Only derived counts and hashes are exported; source recordings stay outside Git.
"""
import argparse
from collections import Counter
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'experiments' / 'indoor-replay'))
from loaders import load_ipin
from detector import Config, MagneticRevisitDetector, MagneticSample, Provenance
from evaluation import Pair, radio_gate, summarize

ARCHIVE_MD5 = 'e2d7c6101e9565d857abf228d52c93f4'


class TrailingRadio:
    """Past five seconds of received observations, not a synchronized full scan."""
    def __init__(self):
        self.rows = {}

    def observe(self, t, identifier, rssi):
        self.rows[identifier] = (t, rssi)

    def snapshot(self, t):
        self.rows = {key: row for key, row in self.rows.items() if 0 <= t-row[0] <= 5}
        ranked = sorted(((row[1], key) for key, row in self.rows.items() if row[1] >= -85), reverse=True)
        return frozenset(key for _, key in ranked[:12])


def generate(events, device_id, context_capacity=None, feature_clock='receipt', decision_log=None):
    """Accept observations only. References are deliberately not an argument."""
    detector = MagneticRevisitDetector()
    context_capacity = Config().max_index_windows if context_capacity is None else context_capacity
    if type(context_capacity) is not int or context_capacity < 1:
        raise ValueError('Context capacity must be a positive integer')
    if feature_clock not in ('receipt', 'native'):
        raise ValueError('Choose an explicit feature clock')
    provenance = Provenance(device_id, 'IPIN_MAGN', 'source-calibrated-epoch-unreported',
                            'android-device-axes-unregistered',
                            'IPIN-app-receipt-seconds' if feature_clock == 'receipt' else 'IPIN-magnetic-native-seconds')
    radio = TrailingRadio()
    contexts, pairs = {}, []
    statuses, emitted, gates, invalid_reasons = Counter(), Counter(), Counter(), Counter()
    mag_count, causal_violations, context_evictions, receipt_ties_with_native_progress = 0, 0, 0, 0
    missing_endpoint_metadata = 0
    last_event_t, previous_mag = -math.inf, None
    for event in events:
        if not math.isfinite(event.t) or event.t < last_event_t:
            raise ValueError('Observations must arrive on a finite nondecreasing receipt clock')
        last_event_t = event.t
        if event.kind == 'wifi':
            radio.observe(event.t, event.values['id'], event.values['rssi_dbm'])
        elif event.kind == 'magnetic':
            mag_count += 1
            if (previous_mag is not None and event.t == previous_mag.t
                    and event.native_time is not None and previous_mag.native_time is not None
                    and event.native_time > previous_mag.native_time):
                receipt_ties_with_native_progress += 1
            previous_mag = event
            v = event.values
            decision = detector.ingest(MagneticSample(
                t_s=event.t if feature_clock == 'receipt' else event.native_time,
                sample_id=event.event_id, provenance=provenance,
                vector_ut=(v['x'], v['y'], v['z']), raw_timestamp=event.native_time))
            statuses[decision.status] += 1
            if decision.status == 'invalid':
                invalid_reasons[decision.reason] += 1
            if decision.current_window is None:
                continue
            emitted[decision.status] += 1
            current = decision.current_window
            current_context = radio.snapshot(event.t)
            if decision_log is not None:
                # Write-only output for later audit; no labels or scorer feedback.
                decision_log.append((current, event.t, current_context, decision.status,
                                     decision.candidates[0].old.window_id if decision.candidates else None))
            for candidate in decision.candidates:
                if candidate.old.end_s >= candidate.current.start_s:
                    causal_violations += 1
                old_context = contexts.get(candidate.old.window_id)
                gate = 'context_evicted' if old_context is None else radio_gate(current_context, old_context[0])
                gates[gate] += 1
                if feature_clock == 'receipt':
                    pairs.append(Pair(candidate.current.end_s, candidate.old.end_s, gate))
                elif old_context is not None:
                    # Join clocks by the identity of the endpoint observation.
                    # This is not a fit or equation between their numeric epochs.
                    pairs.append(Pair(event.t, old_context[1], gate))
                else:
                    missing_endpoint_metadata += 1
            # Match the detector FIFO: low-information windows are not enrolled.
            if decision.status != 'low_information':
                contexts[current.window_id] = (current_context, event.t)
            while len(contexts) > context_capacity:
                del contexts[next(iter(contexts))]
                context_evictions += 1
    return pairs, {'magnetic_observations': mag_count, 'ingest_statuses': dict(statuses),
                   'emitted_window_decisions': dict(emitted), 'radio_gate_counts': dict(gates),
                   'invalid_reasons': dict(invalid_reasons),
                   'magnetic_receipt_ties_with_increasing_native_time': receipt_ties_with_native_progress,
                   'radio_context_evictions': context_evictions,
                   'candidates_missing_endpoint_metadata': missing_endpoint_metadata,
                   'causal_overlap_violations': causal_violations,
                   'retained_informative_windows': detector.retained_window_count}


def checksum(path):
    digest = hashlib.md5()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    if digest.hexdigest() != ARCHIVE_MD5:
        raise ValueError('Public archive checksum does not match the organizer copy')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin', required=True, type=Path)
    parser.add_argument('--trials', nargs='+', choices=('03', '04'), default=['03', '04'])
    parser.add_argument('--feature-clock', choices=('receipt', 'native'), default='receipt')
    parser.add_argument('--output', type=Path, default=Path('/tmp/walkthu-magnetic-revisit-results.json'))
    args = parser.parse_args()
    checksum(args.ipin)
    result = {'evidence_class': 'real_public_observations_with_sparse_held_out_endpoint_checks',
              'archive_md5': ARCHIVE_MD5, 'detector_config_frozen_before_scoring': asdict(Config()),
              'feature_clock': args.feature_clock,
              'radio_gate': {'window_s': 5, 'strongest_limit': 12, 'minimum_rssi_dbm': -85,
                             'minimum_jaccard': 0.5, 'missing_is': 'unavailable'},
              'evaluation': {'endpoint_reference_tolerance_s': 1, 'compatible_distance_m': 3,
                             'conflicting_distance_m': 8, 'different_floor': 'conflicting'},
              'limits': ['No detector thresholds fitted to reference labels',
                         'Source calibrated magnetic epoch stability is assumed, not verified',
                         'Receipt-order ingestion; explicit feature clock with both endpoint timestamps preserved',
                         'Native mode joins endpoint receipt context by event identity, not assumed clock equality',
                         'No scan-ahead, pre-survey fingerprint map, coordinates or floors supplied to detector',
                         'Candidate output never corrects physical position',
                         'Fixed sample-index RMSE has no speed, reversal or time-warp invariance',
                         '7.5-second nominal windows can span longer with permitted retained-sample gaps',
                         'Same competition environment; no cross-building or iPhone qualification',
                         'No recall or continuous-position accuracy claim; unscorable is not correct'],
              'trials': {}}
    for trial in args.trials:
        member = f'IPIN2025_T3_ScoringTrial{trial}' + ('sorted.txt' if trial == '04' else '.txt')
        recording = load_ipin(args.ipin, member, f'GT_IPIN2025_T3_ScoringTrial{trial}.csv')
        decisions = []
        pairs, diagnostic = generate(recording.events, f'public-scoring{trial}',
                                     feature_clock=args.feature_clock, decision_log=decisions)
        # References enter only after all online candidate decisions are complete.
        from pair_audit import ObservedWindow, audit_windows
        audit = audit_windows([ObservedWindow(*row) for row in decisions], recording.references)
        result['trials'][trial] = {
            'raw_log_sha256': recording.metadata['sha256'],
            'observations': len(recording.events),
            'duration_s': recording.events[-1].t-recording.events[0].t,
            'diagnostic': diagnostic,
            'magnetic_only': summarize(pairs, recording.references),
            'magnetic_with_radio_available_pass': summarize([p for p in pairs if p.radio_gate == 'pass'], recording.references),
            'radio_rejected': summarize([p for p in pairs if p.radio_gate == 'reject'], recording.references),
            'radio_unavailable': summarize([p for p in pairs if p.radio_gate == 'unavailable'], recording.references),
            'radio_context_evicted': summarize([p for p in pairs if p.radio_gate == 'context_evicted'], recording.references),
            'exploratory_sparse_window_pair_audit': audit,
        }
        print(f'Public trial {trial} completed: {len(pairs)} provisional candidates', flush=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2, allow_nan=False) + '\n')
    print(f'Derived results: {args.output}')


if __name__ == '__main__':
    main()
