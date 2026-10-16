"""MIT. Sealed raw metadata/count projections only; no pose/GT scoring."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import time

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('quota_original_long', HERE/'long-run.py')
original = importlib.util.module_from_spec(spec)
spec.loader.exec_module(original)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def describe(case, folder):
    path = folder/'raw.jsonl'
    if not path.exists():
        return {'raw_file_present': False, 'raw_rows': 0, 'planned_queries': case['expected']}, [], []
    if path.is_symlink() or path.stat().st_size > 32*1024*1024:
        raise ValueError('bounded-sealed-file')
    logical_rows, input_rows = [], []
    reasons, candidates = {}, []
    first_loss = None
    last_candidate = None
    raw_hash = hashlib.sha256()
    with path.open('rb') as source:
        for ordinal, line in enumerate(source):
            if len(line) > 1024*1024 or ordinal >= case['expected']:
                raise ValueError('bounded-sealed-row')
            raw_hash.update(line)
            row = json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('finite-json')))
            if row['input']['source_camera_index'] != ordinal:
                raise ValueError('sealed-source-order')
            logical_rows.append(digest(original.logical(row)))
            input_rows.append(digest(row['input']))
            provider = row.get('provider') or {}
            reason = provider.get('reason')
            if isinstance(reason, str) and len(reason) <= 256:
                reasons[reason] = reasons.get(reason, 0)+1
            candidate = provider.get('candidate')
            if candidate:
                if candidate['nativeQualified'] is not False:
                    raise ValueError('no-native-position')
                candidates.append(ordinal)
                last_candidate = {'index': ordinal, 'continuous_landmarks': candidate['continuousLandmarks'],
                                  'consecutive_supported': candidate['consecutiveSupportedEmissions']}
            if first_loss is None and provider.get('state') == 'lost':
                out = row.get('output') or {}
                packet = out.get('source_support_observer') or {}
                begin, finish = packet.get('optimizer_begin') or {}, packet.get('optimizer_finish') or {}
                first_loss = {'index': ordinal, 'reason': reason, 'frontend_state': row['frontend_state'],
                    'frontend_reason': row['frontend_reason'], 'frontend_quality': row['frontend_quality'],
                    'support_count': out.get('support_count'), 'persistent_ids': out.get('persistent_ids'),
                    'pixel_bbox_area_ratio': out.get('pixel_bbox_area_ratio'), 'support_lost': out.get('support_lost'),
                    'source_valid': out.get('source_valid'),
                    'pre_graph_associated': (packet.get('graph_before') or {}).get('unique_associated_ids'),
                    'post_graph_associated': (packet.get('graph_after') or {}).get('unique_associated_ids'),
                    'optimizer_begin': {k: begin.get(k) for k in ('attempted', 'active_states')},
                    'optimizer_finish': {k: finish.get(k) for k in ('converged', 'terminated', 'iterations', 'rejected_iterations', 'source_reason', 'reason_bytes', 'reason_truncated')},
                    'last_prior_candidate_lineage': last_candidate,
                    'current_mature_lineage_at_early_solver_rejection': None,
                    'observer_faults': {k: packet.get(k) for k in ('metadata_complete', 'invalid_event', 'duplicate_events', 'dropped_events', 'linearization_order_failures', 'callback_faults_before_emit', 'invalid_raw_clock_events', 'dropped_frames')}}
    raw_sha = raw_hash.hexdigest()
    if original.sha(path) != raw_sha:
        raise ValueError('sealed-file-changed')
    count = len(logical_rows)
    return {'raw_file_present': True, 'raw_sha256': raw_sha, 'raw_bytes': path.stat().st_size,
            'raw_rows': count, 'planned_queries': case['expected'], 'missing_raw_queries': case['expected']-count,
            'summary_processed': case.get('summary', {}).get('processed'),
            'raw_minus_summary_counter': count-case.get('summary', {}).get('processed', 0),
            'candidate_count': len(candidates), 'first_candidate_index': candidates[0] if candidates else None,
            'last_candidate_index': candidates[-1] if candidates else None, 'first_loss': first_loss,
            'provider_reasons': reasons}, logical_rows, input_rows


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--directory', required=True)
    cli.add_argument('--receipt-sha256', required=True)
    cli.add_argument('--output', required=True)
    args = cli.parse_args()
    start = time.monotonic()
    os.sched_setaffinity(0, {2})
    def deadline(_a, _b):
        raise TimeoutError('metadata-cap')
    signal.signal(signal.SIGALRM, deadline)
    signal.alarm(30)
    root = Path(args.directory)
    receipt_file = root/'receipt.json'
    if original.sha(receipt_file) != args.receipt_sha256:
        raise ValueError('terminal-receipt-identity')
    receipt = json.loads(receipt_file.read_text())
    if receipt['status'] != 'failed' or receipt['remaining_owned'] != [] or any(case.get('remaining_owned') != [] for case in receipt['cases'].values()):
        raise ValueError('terminal-sealed-owned-cleanup-required')
    result = {'kind': 'post-seal descriptive metadata; not a new gate or planned601/301 comparison pass',
              'receipt_sha256': args.receipt_sha256, 'upstream_passed': False, 'ground_truth_read': False,
              'native_qualified_positions': 0, 'cases': {}, 'available_prefix_agreement': {},
              'common_available_nominal_inputs': {}, 'raw_coordinates_or_poses_published': False}
    logical_rows, inputs = {}, {}
    for name, case in receipt['cases'].items():
        result['cases'][name], logical_rows[name], inputs[name] = describe(case, root/name)
    for method in original.METHODS:
        full, prefix = logical_rows[method+'-nominal'], logical_rows[method+'-prefix']
        count = min(len(full), len(prefix), 301)
        differences = [i for i in range(count) if full[i] != prefix[i]]
        result['available_prefix_agreement'][method] = {'available_pairs': count, 'planned_pairs': 301,
            'matched': count-len(differences), 'first_difference_index': differences[0] if differences else None,
            'missing_planned_pairs': 301-count, 'official_full_comparison': 'not-executed', 'does_not_restore_whole_pass': True}
    common = min(len(inputs[method+'-nominal']) for method in original.METHODS)
    differences = [i for i in range(common) if len({inputs[method+'-nominal'][i] for method in original.METHODS}) != 1]
    result['common_available_nominal_inputs'] = {'count': common, 'matched_across_all_three': common-len(differences),
        'first_difference_index': differences[0] if differences else None, 'planned_per_method': 601,
        'does_not_claim_all601_input_equality': True}
    if original.sha(receipt_file) != args.receipt_sha256:
        raise ValueError('terminal-receipt-changed')
    signal.alarm(0)
    result['metadata_elapsed_s'] = time.monotonic()-start
    result['metadata_execution_cap_s'] = 30
    result['metadata_source_sha256'] = original.sha(__file__)
    Path(args.output).write_text(json.dumps(result, indent=2, allow_nan=False)+'\n')
    print(json.dumps({'cases': len(result['cases']), 'elapsed_s': result['metadata_elapsed_s'],
                     'available_prefix_agreement': result['available_prefix_agreement'],
                     'common_inputs': result['common_available_nominal_inputs']}))


if __name__ == '__main__':
    main()
