"""One fixed cached-session run; references are inaccessible until predictions seal.

Executed only by run_cached.py. Per-window metadata remains in the external run
directory. This module never downloads, fits, trains on holdout, or publishes fixes.
"""
import argparse
from collections import Counter
from dataclasses import asdict
from decimal import Decimal
import hashlib
import json
import math
import os
from pathlib import Path
import resource
import sys
import time
import types
import unittest

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]


def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def write_json(path, value):
    temporary = path.with_suffix(path.suffix + '.pending')
    with temporary.open('w') as stream:
        json.dump(value, stream, indent=2, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())
    temporary.replace(path)


def verify_sources(policy):
    cached = {}
    for relative, expected in policy['source_sha256'].items():
        path = REPO / relative
        body = path.read_bytes()
        if hashlib.sha256(body).hexdigest() != expected:
            raise RuntimeError('frozen source identity differs')
        cached[relative] = body
    return cached


def load_verified(name, relative, cached):
    """Use the SAME bytes that were checked, including transitive matcher imports."""
    module = types.ModuleType(name)
    module.__file__ = str(REPO / relative)
    sys.modules[name] = module  # dataclasses resolve their declaring module here.
    exec(compile(cached[relative], module.__file__, 'exec'), module.__dict__)
    return module


def generate_predictions(engine, labels, rows, check):
    """Only orchestration differs from old generate(): retain every abstention.

    All matching, informative-window selection, stride, clipping, pruning, DTW,
    grouping and direction rules are the unchanged engine functions. Enrollment
    stops at the original source-time midpoint, including its inclusive boundary.
    """
    midpoint = (rows[0].source_time_us + rows[-1].source_time_us) // 2
    index = engine.Index()
    counts = Counter()
    phase_counts = {k: Counter() for k in ('first_half', 'midpoint_spanning', 'verification')}
    queries = []
    frozen = None
    crossing = 0
    phases = Counter()
    for window in engine.emit_windows(rows, counts):
        check()
        phase = ('first_half' if window.end_us <= midpoint else
                 'midpoint_spanning' if window.start_us <= midpoint else 'verification')
        phases[phase] += 1; counts['emitted_windows'] += 1
        useful = engine.informative(window)
        if phase == 'midpoint_spanning':
            crossing += 1
        if phase == 'verification' and frozen is None:
            frozen = tuple(index.rows)  # actual retained first-half index, before ANY query.
        if not useful:
            counts['low_information'] += 1; phase_counts[phase]['low_information'] += 1
            if phase == 'verification':
                queries.append(labels.Prediction(labels.Window(str(window.id), window.start_us, window.end_us), 'low_information'))
            continue
        if phase == 'first_half':
            if frozen is not None:
                raise RuntimeError('source phase moved back into training')
            index.enroll(window); phase_counts[phase]['enrolled'] += 1
            continue
        if phase == 'midpoint_spanning':
            phase_counts[phase]['excluded'] += 1
            continue
        status, pair = index.query(window, phase)
        if tuple(index.rows) != frozen:
            raise RuntimeError('heldout query mutated frozen index')
        phase_counts[phase][status] += 1; counts[status] += 1
        query = labels.Window(str(window.id), window.start_us, window.end_us)
        if pair is None:
            queries.append(labels.Prediction(query, status))
        else:
            if status != 'candidate' or pair.current_us != window.end_us or pair.phase != 'verification' or pair.source != window.source:
                raise RuntimeError('actual pair/source/current-window identity differs')
            matches = [old for old, _, _ in frozen if pair.prior_us ==
                       (old.start_us if pair.direction == 'reverse' else old.end_us)]
            if len(matches) != 1:
                raise RuntimeError('pair anchor does not identify exactly one enrolled window')
            queries.append(labels.Prediction(query, status, str(matches[0].id), pair.direction, pair.prior_us))
    frozen = tuple(index.rows) if frozen is None else frozen
    training = [labels.Window(str(w.id), w.start_us, w.end_us) for w, _, _ in frozen]
    batch = labels.seal_predictions(training, queries, midpoint, crossing)
    if len(batch.queries) != phases['verification'] or sum(phases.values()) != counts['emitted_windows']:
        raise RuntimeError('complete heldout or split denominator differs')
    diagnostic = {'mode': 'frozen_first_half', 'counts': dict(counts),
        'phase_counts': {k: dict(v) for k, v in phase_counts.items()},
        'retained_history_windows': len(index.rows), 'direction_comparisons': index.comparisons,
        'safe_envelope_pruned': index.pruned, 'dtw_visited_cells': index.cells,
        'verification_enrollment': False,
        'source': {k: getattr(engine.SOURCE, k) for k in engine.SOURCE.__slots__}}
    return batch, diagnostic, dict(phases)


def covariance_summary(labels, batch, trajectory, path, expected, output, check):
    labels.require_seal(batch)
    if type(trajectory) is not labels.Trajectory or trajectory._batch is not batch:
        raise ValueError('covariance correspondence requires this exact sealed batch')
    if path.stat().st_size > 1024 * 1024:
        raise RuntimeError('covariance input exceeds fixed cap')
    digest = hashlib.sha256(); counts = Counter(); offsets = []; previous = None
    with path.open('rb') as source, output.open('w') as stream:
        for index, line in enumerate(source):
            check()
            if len(line) > 4096 or index >= 4096:
                raise RuntimeError('covariance row/line cap exceeded')
            digest.update(line); fields = line.decode('ascii').strip().split(',')
            if len(fields) != 22:
                raise RuntimeError('expected covariance timestamp plus 21 values')
            number = Decimal(fields[0])
            if not number.is_finite() or number != number.to_integral_value():
                raise RuntimeError('covariance timestamp is not integral source microseconds')
            timestamp = labels.exact_us(int(number))
            if previous is not None and timestamp <= previous:
                raise RuntimeError('covariance source order differs; no sorting')
            previous = timestamp
            covariance = tuple(float(v) for v in fields[1:])
            if not all(math.isfinite(v) for v in covariance):
                raise RuntimeError('nonfinite covariance quality; no confidence-bound substitution')
            node = trajectory.node_correspondence(timestamp, covariance)
            counts['rows'] += 1; counts[node['status']] += 1
            if 'selected_minus_node_us' in node:
                offsets.append(abs(node['selected_minus_node_us']))
                counts['negative_reported_covariance_diagonal'] += int(not node['covariance_quality']['diagonal_nonnegative'])
            # No positions/covariance values enter the output or candidate generator.
            stream.write(json.dumps({'node_index': index, **node}, allow_nan=False) + '\n')
        stream.flush(); os.fsync(stream.fileno())
    if digest.hexdigest() != expected:
        raise RuntimeError('covariance identity differs')
    offsets.sort()
    return {'counts': dict(counts), 'absolute_nearest_delta_us': {
        'minimum': min(offsets, default=None), 'upper_median': offsets[len(offsets)//2] if offsets else None,
        'maximum': max(offsets, default=None)}, 'clock_offset_fitted': False,
        'covariance_guaranteed_error_bound': False, 'historical_exact_join_tier_rewritten': False}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--policy', type=Path, required=True)
    parser.add_argument('--expected-policy-sha256', required=True)
    parser.add_argument('--attempt', type=Path, required=True)
    parser.add_argument('--started', type=float, required=True)
    args = parser.parse_args(argv)
    resource.setrlimit(resource.RLIMIT_FSIZE, (32 * 1024 * 1024,) * 2)
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_AS, (2 * 1024 * 1024 * 1024,) * 2)
    raw = args.policy.read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.expected_policy_sha256:
        raise RuntimeError('externally selected policy identity differs')
    policy = json.loads(raw)
    cached = verify_sources(policy)
    receipt = {'schema': 'walkthu-reference-label-cached-worker-v1', 'status': 'pending',
        'phase': 'admission', 'predictions_sealed_before_reference_access': False,
        'reference_access_started': False, 'phases': {name: 'not-executed' for name in policy['phases']}}
    destination = args.attempt / 'worker.json'

    def check():
        if not math.isfinite(args.started) or time.monotonic() - args.started >= 280:
            raise TimeoutError('280s work deadline leaves 20s for cleanup/publication inside 300s')

    def phase(name):
        check(); receipt['phase'] = name; receipt['phases'][name] = 'started'
        write_json(destination, receipt)

    def done(name):
        receipt['phases'][name] = 'completed'; write_json(destination, receipt)

    try:
        phase('authored-orchestration-controls')
        for name, relative in policy['module_sources'].items():
            load_verified(name, relative, cached)
        engine, labels = sys.modules['cached_nclt_engine'], sys.modules['reference_labels']
        # Execute these NEW orchestration controls in the same capped worker.
        # The already-passed 25 reference-adapter tests are not rehearsed here.
        sys.modules['cached_worker'] = sys.modules[__name__]
        controls = load_verified('test_cached_runner', policy['controls_source'], cached)
        tests = unittest.defaultTestLoader.loadTestsFromModule(controls)
        result = unittest.TextTestRunner(verbosity=2).run(tests)
        receipt['authored_controls'] = {'run': result.testsRun, 'failures': len(result.failures),
            'errors': len(result.errors), 'skipped': len(result.skipped)}
        if not result.wasSuccessful() or result.testsRun != policy['authored_controls'] or result.skipped:
            raise RuntimeError('all new authored orchestration controls must pass before public input')
        verify_sources(policy)
        done('authored-orchestration-controls')
        phase('magnetic-predictions')
        # No reference file is even stat'ed/hashed before predictions have sealed.
        signal = Path(policy['cache']) / 'ms25.csv'
        if signal.stat().st_size > 64 * 1024 * 1024 or sha(signal) != policy['input_sha256']['ms25.csv']:
            raise RuntimeError('fixed magnetic input identity/cap differs')
        rows, parse_counts = engine.read_magnetic(signal)
        if len(rows) != 269979 or len(rows) > 300000:
            raise RuntimeError('fixed complete source row denominator differs')
        batch, diagnostic, phase_counts = generate_predictions(engine, labels, rows, check)
        old = json.loads(cached['experiments/nclt-magnetic-reference/results.json'])
        if diagnostic != old['modes']['frozen_first_half']['diagnostic']:
            raise RuntimeError('unchanged frozen matcher aggregate differs; no label access')
        metadata = {'cutoff_us': batch.cutoff_us, 'training': [asdict(w) for w in batch.training],
            'queries': [asdict(p) for p in batch.queries],
            'excluded_split_boundary_windows': batch.excluded_split_boundary_windows,
            'all_queries_retained': len(batch.queries) == phase_counts.get('verification', 0)}
        write_json(args.attempt / 'sealed-predictions.json', metadata)
        seal = sha(args.attempt / 'sealed-predictions.json')
        receipt.update(predictions_sealed_before_reference_access=True, prediction_seal_sha256=seal)
        done('magnetic-predictions')
        del rows  # raw signal/features never enter label construction.
        phase('provided-trajectory-labels')
        receipt['reference_access_started'] = True; write_json(destination, receipt)
        trajectory = labels.read_cached_trajectory(batch, Path(policy['cache']) / 'groundtruth_2012-01-08.csv',
            policy['input_sha256']['groundtruth_2012-01-08.csv'])
        check()
        outcome = labels.label_all_queries(batch, trajectory)
        if outcome['counts']['all_queries'] != len(batch.queries):
            raise RuntimeError('all-query label denominator differs')
        done('provided-trajectory-labels')
        phase('official-nearest-node-correspondence')
        nodes = covariance_summary(labels, batch, trajectory, Path(policy['cache']) / 'cov_2012-01-08.csv',
            policy['input_sha256']['cov_2012-01-08.csv'], args.attempt / 'node-correspondence.ndjson', check)
        if nodes['counts']['rows'] != 1297:
            raise RuntimeError('all covariance nodes required')
        done('official-nearest-node-correspondence')
        phase('postguards-and-aggregate')
        verify_sources(policy)
        if args.policy.read_bytes() != raw or sha(args.attempt / 'sealed-predictions.json') != seal:
            raise RuntimeError('policy or sealed prediction bytes changed')
        # Post-read identities also cover the original signal: reference feedback
        # cannot silently replace a changed source after generation.
        for name, expected in policy['input_sha256'].items():
            check()
            if sha(Path(policy['cache']) / name) != expected:
                raise RuntimeError('cached input changed during run')
        summary = {'schema': 'walkthu-cross-modal-provided-reference-negative-summary-v1',
            'session': 'NCLT-2012-01-08', 'source_rows': parse_counts, 'split_complete_windows': phase_counts,
            'frozen_training_windows': len(batch.training), 'heldout_queries': len(batch.queries),
            'prediction_statuses': dict(Counter(p.status for p in batch.queries)),
            'original_frozen_matcher_diagnostic_exactly_equal': True,
            'individual_old_pair_parity_claimed': False, 'labels': outcome, 'node_correspondence': nodes,
            'all_predictions_sealed_before_reference_access': True,
            'heldout_training_or_threshold_tuning': False, 'population_false_positive_rate': None,
            'physical_truth_or_hardware_qualification': False, 'automatic_fix_authorized': False,
            'source_sha256': policy['source_sha256'], 'input_sha256': policy['input_sha256']}
        write_json(args.attempt / 'aggregate.json', summary)
        done('postguards-and-aggregate')
        check(); receipt['status'] = 'passed'
    except BaseException as error:
        receipt['status'] = 'failed'
        # Raw CSV values and private filesystem paths never enter an error body.
        receipt['error_type'] = type(error).__name__
        if receipt['phase'] in receipt['phases']:
            receipt['phases'][receipt['phase']] = 'failed'
    receipt['wall_s_lower_bound_before_final_publication'] = time.monotonic() - args.started
    write_json(destination, receipt)
    post_write = time.monotonic() - args.started
    if post_write >= 280:
        receipt['status'] = 'failed'; receipt['deadline_exceeded_after_publication'] = True
        write_json(destination, receipt)
    print(json.dumps({'status': receipt['status'], 'post_write_wall_s_lower_bound': time.monotonic() - args.started}), flush=True)
    return 0 if receipt['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
