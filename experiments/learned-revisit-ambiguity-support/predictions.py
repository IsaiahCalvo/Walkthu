"""Two source-identical prediction passes; no reference input or CSV reader here."""
from dataclasses import asdict

from observer import SupportObserver, canonical, load_modules, number


def metadata(batch):
    return {'cutoff_us': batch.cutoff_us, 'training': [asdict(w) for w in batch.training],
            'queries': [asdict(p) for p in batch.queries],
            'excluded_split_boundary_windows': batch.excluded_split_boundary_windows,
            'all_queries_retained': True}


def predict_compare(repo, rows, support_path, predictions_path, check, expected_metadata=None):
    """Freeze BOTH unmodified and instrumented predictions, then compare exactly.

    Caller owns the explicit cached-input hash/clock/output/whole-time guards.
    Replaying the original engine is a diagnostic baseline pass, not additional
    training or independent query evidence. No reference path is accepted.
    """
    pairs = {}
    with load_modules(repo) as (baseline, labels, worker):
        original = baseline.Index.query

        def capture(index, current, phase):
            result = original(index, current, phase)
            status, pair = result
            pairs[current.id] = [status, None if pair is None else
                [pair.current_us, pair.prior_us, pair.direction, number(pair.distance_ut), pair.phase]]
            return result

        baseline.Index.query = capture
        old_batch, old_diagnostic, old_phases = worker.generate_predictions(baseline, labels, rows, check)
        old_metadata = metadata(old_batch)
        if expected_metadata is not None and canonical(old_metadata) != canonical(expected_metadata):
            raise RuntimeError('predictions differ from sealed historical metadata; no labels')
    observer = SupportObserver(support_path)
    try:
        with load_modules(repo, observer) as (engine, labels, worker):
            batch, diagnostic, phases = worker.generate_predictions(engine, labels, rows, check)
            if (canonical(metadata(batch)) != canonical(old_metadata) or diagnostic != old_diagnostic or
                    phases != old_phases or {key: row['result'] for key, row in observer.queries.items()} != pairs):
                raise RuntimeError('instrumented winner/status/distance/counter differs; no labels')
            seal = observer.seal(batch, labels, predictions_path)
            proof = {'prediction_metadata_bit_exact': True, 'actual_winner_distance_binary64_exact': True,
                     'direction_and_anchor_exact': True, 'old_diagnostic_exact': True,
                     'all_queries': len(batch.queries), 'frozen_training': len(batch.training),
                     'directional_alternatives': observer.directions, 'baseline_passes': 1,
                     'instrumented_passes': 1, 'additional_independent_queries': 0,
                     'reference_access_started': False}
            return batch, labels, seal, proof
    except BaseException:
        observer.close_failed()
        raise
