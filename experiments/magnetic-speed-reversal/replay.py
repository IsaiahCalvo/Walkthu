"""Paired causal public replay. Writes aggregate counts/hashes only."""
import argparse
from collections import Counter, OrderedDict
from dataclasses import asdict
import hashlib
import json
import math
from pathlib import Path
import subprocess
import sys
import time

from candidate import BASE, SpeedReversalCandidate
from detector import Config, MagneticSample, Provenance
from evaluation import Pair, radio_gate, summarize
from run_public import TrailingRadio, load_ipin
from start_at_fix import first_fix_time, run_native

ARCHIVE_SHA = '120049c79f0e75bb8de5cb01ce50e299b7b0c29e5b75bad7d88655bd167f2d77'
HERE = Path(__file__).resolve().parent
FROZEN_PROTOCOL_SHA = 'c848266ce326bfe6cb501668cc5014878100018d337270a1dac685d69b9a3a99'


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1048576), b''):
            digest.update(block)
    return digest.hexdigest()


def assert_protocol(path):
    if sha(path) != FROZEN_PROTOCOL_SHA:
        raise RuntimeError('protocol differs from the pre-data frozen SHA256')


def assert_sources(fingerprints, root):
    if any(sha(root/name) != digest for name, digest in fingerprints.items()):
        raise RuntimeError('source changed during replay; evidence rejected')


def generate(events, device_id):
    """Observation-only boundary. No references, coordinates, or floor argument."""
    detector = SpeedReversalCandidate()
    provenance = Provenance(device_id, 'IPIN_MAGN', 'source-calibrated-epoch-unreported',
                            'android-device-axes-unregistered', 'IPIN-magnetic-native-seconds')
    radio = TrailingRadio()
    sample_contexts, window_contexts = OrderedDict(), OrderedDict()
    statuses, directions, gates, invalid_reasons = Counter(), Counter(), Counter(), Counter()
    pairs, decisions = [], []
    missing_context, overlap, sample_evictions, window_evictions = 0, 0, 0, 0
    last_t = -math.inf
    for event in events:
        if not math.isfinite(event.t) or event.t < last_t:
            raise ValueError('receipt stream must be nondecreasing; no native sorting')
        last_t = event.t
        if event.kind == 'wifi':
            radio.observe(event.t, event.values['id'], event.values['rssi_dbm'])
        elif event.kind == 'magnetic':
            # Exact native/receipt text remains separate from parsed feature time.
            raw_native = event.raw[2] if event.raw is not None else event.native_time
            raw_receipt = event.raw[1] if event.raw is not None else event.received_time
            context = (event.t, radio.snapshot(event.t), raw_receipt, raw_native, event.event_id)
            sample_contexts[event.event_id] = context
            while len(sample_contexts) > 4096:
                sample_contexts.popitem(last=False); sample_evictions += 1
            v = event.values
            decision = detector.ingest(MagneticSample(event.native_time, event.event_id, provenance,
                                                       vector_ut=(v['x'], v['y'], v['z']),
                                                       raw_timestamp=raw_native))
            statuses[decision.status] += 1
            if decision.status == 'invalid':
                invalid_reasons[decision.reason] += 1
            current = decision.current
            if current is None:
                continue
            decisions.append((current.window_id, decision.status,
                              tuple((m.old.window_id, m.direction, m.prior_anchor.sample_id)
                                    for m in decision.candidates)))
            for match in decision.candidates:
                directions[match.direction] += 1
                if match.old.end_s >= current.start_s:
                    overlap += 1
                old_context = window_contexts.get(match.old.window_id, {}).get(match.direction)
                if old_context is None:
                    missing_context += 1; gates['context_evicted'] += 1
                    # No synthetic endpoint timestamp when an identity join fails.
                    continue
                if old_context[4] != match.prior_anchor.sample_id:
                    raise AssertionError('reverse/forward anchor event identity mismatch')
                gate = radio_gate(context[1], old_context[1]); gates[gate] += 1
                pairs.append(Pair(event.t, old_context[0], gate))
            if decision.status not in ('low_information', 'invalid'):
                window_contexts[current.window_id] = {
                    'forward': sample_contexts.get(current.samples[-1].sample_id),
                    'reverse': sample_contexts.get(current.samples[0].sample_id),
                }
            while len(window_contexts) > 1024:
                window_contexts.popitem(last=False); window_evictions += 1
    return pairs, {
        'statuses': dict(statuses), 'invalid_reasons': dict(invalid_reasons), 'emitted_windows': len(decisions),
        'candidate_directions': dict(directions), 'radio_gates': dict(gates),
        'missing_anchor_context': missing_context, 'causal_overlap_violations': overlap,
        'sample_context_fifo_evictions': sample_evictions, 'window_context_fifo_evictions': window_evictions,
        'retained_informative_windows': detector.retained_window_count,
        'dtw_comparisons': detector.comparisons, 'dtw_visited_cells': detector.visited_cells,
        'decision_identity_sha256': hashlib.sha256(repr(decisions).encode()).hexdigest(),
    }


def trial(path, which, prefix_s=None):
    begin = time.monotonic()
    member = f'IPIN2025_T3_ScoringTrial{which}' + ('sorted.txt' if which == '04' else '.txt')
    recording = load_ipin(path, member, f'GT_IPIN2025_T3_ScoringTrial{which}.csv')
    # Loader sorts by receipt time. Audit raw line order before using its result,
    # rather than concealing a rearranged source stream behind a sorting helper.
    original = sorted(recording.events, key=lambda e: int(e.event_id.split(':')[1]))
    receipt_regressions = sum(b.t < a.t for a,b in zip(original, original[1:]))
    if receipt_regressions:
        raise ValueError('source receipt order regresses; refusing sorted replay')
    start = first_fix_time(recording.references)  # time-only disclosure
    events = tuple(e for e in recording.events if e.t >= start and
                   (prefix_s is None or e.t <= start+prefix_s))
    baseline_started = time.monotonic()
    baseline = run_native(events, f'public-scoring{which}', start)
    baseline_seconds = time.monotonic()-baseline_started
    candidate_started = time.monotonic()
    pairs, diagnostic = generate(events, f'public-scoring{which}')
    candidate_seconds = time.monotonic()-candidate_started
    # Independent truth boundary: no feedback into either completed method.
    result = {
        'trial': which, 'scope': 'full_after_first_fix' if prefix_s is None else f'first_{prefix_s:g}_receipt_seconds_after_fix',
        'raw_log_sha256': recording.metadata['sha256'],
        'receipt_regressions_in_original_source': receipt_regressions,
        'observations_retained': len(events),
        'magnetic_retained': sum(e.kind == 'magnetic' for e in events),
        'observations_withheld_before_fix': sum(e.t < start for e in recording.events),
        'removed_preparation_s': start-recording.events[0].t,
        'baseline': {'diagnostic': baseline.diagnostics, 'all': summarize(baseline.pairs, recording.references),
                     'radio_pass': summarize([p for p in baseline.pairs if p.radio_gate == 'pass'], recording.references)},
        'speed_reversal': {'diagnostic': diagnostic, 'all': summarize(pairs, recording.references),
                           'radio_pass': summarize([p for p in pairs if p.radio_gate == 'pass'], recording.references)},
        'runtime_s': {'baseline': baseline_seconds, 'candidate': candidate_seconds,
                      'total_including_load': time.monotonic()-begin},
    }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--worker-trial', choices=('03', '04'))
    parser.add_argument('--prefix-s', type=float)
    args = parser.parse_args()
    if args.worker_trial:
        args.output.write_text(json.dumps(trial(args.ipin, args.worker_trial, args.prefix_s), indent=2)+'\n')
        return
    assert_protocol(HERE/'protocol.md')
    if sha(args.ipin) != ARCHIVE_SHA:
        raise ValueError('archive SHA256 mismatch')
    result = {'protocol_sha256': sha(HERE/'protocol.md'), 'archive_sha256': ARCHIVE_SHA,
              'config': asdict(Config()),
              'provenance': {'feature_clock': 'IPIN-magnetic-native-seconds',
                             'receipt_clock': 'IPIN-app-receipt-seconds',
                             'raw_clock_text': 'native and receipt columns kept separately in local context',
                             'frame': 'android-device-axes-unregistered',
                             'unit': 'uT_source_calibrated',
                             'calibration_epoch': 'unreported_not_verified_stable',
                             'native_binary_identity': None,
                             'cross_clock_mapping_error_s': None},
              'source_sha256': {
                  str(p.relative_to(HERE.parent.parent)): sha(p) for p in
                  [HERE/'candidate.py', HERE/'replay.py', BASE/'detector.py', BASE/'run_public.py',
                   BASE/'start_at_fix.py', BASE/'evaluation.py',
                   HERE.parent/'indoor-replay'/'loaders.py']},
              'trials': {}, 'failures': [],
              'limits': ['Provisional candidates only; no pose or automatic correction',
                         'Sparse endpoint labels cannot establish dense revisit truth or recall',
                         'Calibration epoch unreported; receipt/native clocks not aligned',
                         'Reverse anchors old START; optional radio is correlated not independent truth',
                         'No arbitrary speed/carry or cross-building/device qualification']}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    for which in ('03', '04'):
        for prefix in (None, 600):
            local = args.output.with_name(f'.{args.output.stem}-{which}-worker.json')
            command = [sys.executable, str(Path(__file__).resolve()), '--ipin', str(args.ipin),
                       '--worker-trial', which, '--output', str(local)]
            if prefix is not None:
                command += ['--prefix-s', str(prefix)]
            try:
                subprocess.run(command, check=True, timeout=120, capture_output=True, text=True)
            except (subprocess.TimeoutExpired, subprocess.CalledProcessError) as error:
                result['failures'].append({'trial': which, 'prefix_s': prefix,
                                           'reason': type(error).__name__,
                                           'timeout_s': 120 if isinstance(error, subprocess.TimeoutExpired) else None,
                                           'returncode': getattr(error, 'returncode', None)})
                if prefix is not None:
                    result['trials'][which] = {'status': 'failed_after_fallback'}
                continue
            result['trials'][which] = json.loads(local.read_text())
            local.unlink()
            break
        assert_protocol(HERE/'protocol.md')
        assert_sources(result['source_sha256'], HERE.parent.parent)
        if sha(args.ipin) != ARCHIVE_SHA:
            raise RuntimeError('archive changed during replay; evidence rejected')
        args.output.write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
        print(f'Trial {which}: aggregate replay result saved', flush=True)


if __name__ == '__main__':
    main()
