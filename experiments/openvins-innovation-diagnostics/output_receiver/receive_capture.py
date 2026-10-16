"""Read saved GT-free summaries into bounded per-case diagnostics, never poses."""
import time
STARTED = time.monotonic()
import argparse
import collections
import hashlib
import json
import math
import os
from pathlib import Path

CASES = ((.25, False), (.25, True), (.5, False), (.5, True), (1., False), (1., True))
EXTERNAL = Path('/workspace/scratch/openvins-innovation-external')
MAX_SUMMARY = 16 * 1024**2


def count(value, maximum=2048):
    if type(value) is not int or not 0 <= value <= maximum:
        raise ValueError('Exact bounded diagnostic counter required')
    return value


def checked_json(path, expected, deadline, limit):
    path = Path(path)
    if time.monotonic() >= deadline: raise ValueError('Receiver deadline exceeded')
    if path.is_symlink() or not path.is_file() or path.stat().st_size > limit:
        raise ValueError('Bounded regular diagnostic metadata required')
    initial = path.stat(); parts = []; size = 0; digest = hashlib.sha256()
    with path.open('rb') as stream:
        while block := stream.read(65536):
            if time.monotonic() >= deadline: raise ValueError('Receiver deadline exceeded')
            size += len(block)
            if size > limit: raise ValueError('Diagnostic metadata grew over cap')
            parts.append(block); digest.update(block)
    final = path.stat()
    stamp = lambda item: (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns, item.st_ctime_ns)
    if time.monotonic() >= deadline or stamp(initial) != stamp(final) or digest.hexdigest() != expected:
        raise ValueError('Pinned diagnostic metadata identity differs')
    return json.loads(b''.join(parts), parse_constant=lambda _: (_ for _ in ()).throw(ValueError('Nonfinite metadata')))


def phase_records(records, first, stop):
    selected = [row for row in records if first <= row['query'] < stop]
    totals = collections.Counter(); ranks = collections.Counter(); statuses = collections.Counter()
    labels = {}; nis_mean = None; valid_total = 0
    for row in selected:
        gates = row['original_gates']; information = row['information']
        for key in ('valid_original_innovations', 'invalid_original_innovations', 'upstream_accepted', 'upstream_rejected'):
            totals[key] += count(gates.get(key), 512)
        valid = gates['valid_original_innovations']; mean = gates.get('nis_per_dof_mean')
        if valid:
            if type(mean) not in (int, float) or not math.isfinite(mean) or mean < 0:
                raise ValueError('Saved valid-innovation mean is unavailable')
            nis_mean = mean if nis_mean is None else nis_mean + (mean - nis_mean) * (valid / (valid_total + valid))
            valid_total += valid
        elif mean is not None:
            raise ValueError('A mean cannot supply missing innovations')
        if gates['valid_original_innovations'] + gates['invalid_original_innovations'] != gates['upstream_accepted'] + gates['upstream_rejected']:
            raise ValueError('Saved innovation counters do not conserve')
        status = information.get('information_status')
        if not isinstance(status, str) or len(status) > 128: raise ValueError('Saved local information status absent')
        statuses[status] += 1
        rank = information.get('conditional_rank')
        if status == 'local-linear-accepted-measurements-only':
            names = information.get('calibration_labels'); scales = information.get('parameter_unit_scales')
            if (not isinstance(names, list) or not 1 <= len(names) <= 14 or
                    any(not isinstance(name, str) or len(name) > 128 for name in names) or
                    not isinstance(scales, list) or len(scales) != len(names) or
                    any(type(scale) not in (int, float) or not math.isfinite(scale) or scale <= 0 for scale in scales)):
                raise ValueError('Saved calibration labels/units absent')
            count(rank, len(names))
            key = json.dumps([names, scales], separators=(',', ':'))
            labels[key] = {'calibration_labels': names, 'parameter_unit_scales': scales}
            ranks[str(rank) + '/' + str(len(names))] += 1
        elif rank is not None:
            raise ValueError('Unavailable/fixed-prior information cannot acquire a rank')
    return {'camera_denominator': stop-first, 'updates': len(selected), 'cameras_with_updates': len({row['query'] for row in selected}),
            'cameras_without_updates': stop-first-len({row['query'] for row in selected}),
            'original_gate_totals': dict(totals), 'saved_nis_per_dof_weighted_mean': nis_mean,
            'saved_local_information_statuses': dict(statuses), 'saved_conditional_rank_counts': dict(ranks),
            'saved_parameter_units': list(labels.values()), 'global_observability_certificate': False}


def receive(receipt, attempt_root, deadline):
    if (receipt.get('schema') != 'walkthu-openvins-innovation-hook-capture-v1' or
            receipt.get('query_denominator') != 601 or receipt.get('warmup_denominator') != 401 or
            receipt.get('suffix_denominator') != 200 or receipt.get('reference_K_GT_pose_labels_opened') is not False or
            receipt.get('seed_selected') is not None or receipt.get('metric_provider_qualified') is not False or
            receipt.get('source_to_session_clock_mapping') is not None):
        raise ValueError('Fixed GT-free experiment scope differs')
    cases = receipt.get('cases')
    if not isinstance(cases, list) or len(cases) != 6: raise ValueError('All six fixed outcomes must be retained')
    outputs = []
    for index, (case, prior) in enumerate(zip(cases, CASES)):
        if (type(case.get('index')) is not int or case['index'] != index or
                type(case.get('focal_fraction')) not in (int, float) or case['focal_fraction'] != prior[0] or
                type(case.get('refine')) is not bool or case['refine'] is not prior[1]):
            raise ValueError('Fixed case order/policy differs')
        execution = case.get('execution', {})
        item = {'index': index, 'focal_fraction': prior[0], 'refine': prior[1], 'native_case_status': case.get('status'),
                'native_execution_status': execution.get('status'), 'native_exit_code': execution.get('exit_code'),
                'native_no_children_remaining': execution.get('no_children_remaining'),
                'query_denominator': 601, 'warmup_denominator': 401, 'suffix_denominator': 200,
                'diagnostic_status': case.get('diagnostics', {}).get('status', 'unavailable'),
                'diagnostic_native_completed': None, 'warmup': None, 'suffix': None,
                'provider_eligible': False, 'seed_selected': None}
        diagnostic = case.get('diagnostics', {})
        if 'summary_path' in diagnostic:
            try:
                path = Path(diagnostic['summary_path'])
                if path != attempt_root / ('case-' + str(index) + '-summary.json'):
                    raise ValueError('Receiver reads only this case summary, never pose/log/reference files')
                summary = checked_json(path, diagnostic['summary_sha256'], deadline, MAX_SUMMARY)
                rows = summary.get('records'); cameras = count(summary.get('cameras'), 601)
                if (summary.get('schema') != 'walkthu-openvins-innovation-summary-v1' or cameras != 601 or
                        summary.get('seed_selected') is not None or summary.get('metric_provider_qualified') is not False or
                        summary.get('global_observability_certificate') is not False or
                        summary.get('source_to_session_clock_mapping') is not None or
                        not isinstance(rows, list) or len(rows) != count(summary.get('updates')) or
                        any(type(row.get('query')) is not int or not 0 <= row['query'] < 601 or
                            type(row.get('update')) is not int or row['update'] != update for update, row in enumerate(rows)) or
                        any(rows[i]['query'] > rows[i+1]['query'] for i in range(len(rows)-1))):
                    raise ValueError('Saved complete diagnostic denominator/order/scope differs')
                completed = execution.get('status') == 'exited'
                if (summary.get('candidate_completed_successfully') is not completed or
                        summary.get('status') != ('completed-diagnostics' if completed else 'native-failed-diagnostics-only') or
                        count(summary.get('cameras_without_msckf_update'), 601) != 601-len({row['query'] for row in rows})):
                    raise ValueError('Saved diagnostics disagree with original native outcome')
                item.update(receiver_status='saved-diagnostics-only', diagnostic_native_completed=completed,
                            summary_sha256=diagnostic['summary_sha256'],
                            cameras_without_msckf_update=count(summary.get('cameras_without_msckf_update'), 601),
                            warmup=phase_records(rows, 0, 401), suffix=phase_records(rows, 401, 601))
            except (ValueError, KeyError, TypeError, OSError) as error:
                item.update(receiver_status='unavailable', receiver_failure=str(error), warmup=None, suffix=None)
        else:
            item['receiver_status'] = 'unavailable'
        outputs.append(item)
    return {'schema': 'walkthu-openvins-diagnostic-receiver-v1', 'experiment_status': receipt.get('status'),
            'all_native_commands_succeeded': receipt.get('all_native_commands_succeeded'), 'cases': outputs,
            'seed_selected': None, 'provider_eligible': False, 'global_observability_certificate': False,
            'native_qualified_positions': 0, 'source_to_session_clock_mapping': None,
            'limits': ['Read-only view of saved local MSCKF diagnostics; no pose, GT, true K or raw sensor access',
                       'Warmup401 and suffix200 remain separate; suffix can include online adaptation',
                       'Gate means/counts reflect correlated selected innovations, without nominal coverage inference',
                       'Ranks reuse saved frozen units/tolerances; no new solver, threshold, ranking or seed selection',
                       'Native failure and missing diagnostics remain visible; this view never qualifies a location provider']}


def main():
    started = STARTED; deadline = started + 20
    parser = argparse.ArgumentParser()
    parser.add_argument('--receipt', type=Path, required=True)
    parser.add_argument('--receipt-sha256', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    if (args.receipt.parent.parent != EXTERNAL / 'hook-capture-attempts' or args.receipt.name != 'receipt.json' or
            args.output.parent != EXTERNAL or args.output.suffix != '.json'):
        raise ValueError('Only external capture metadata input and a fresh external JSON output are supported')
    receipt = checked_json(args.receipt, args.receipt_sha256, deadline, 2 * 1024**2)
    result = receive(receipt, args.receipt.parent, deadline)
    result.update(receipt_sha256=args.receipt_sha256, receiver_source_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                  wall_s=time.monotonic()-started, persisted_wall_is_lower_bound=True)
    data = (json.dumps(result, indent=2, allow_nan=False)+'\n').encode()
    if len(data) > 1024**2 or time.monotonic() >= deadline: raise ValueError('Receiver output/time cap')
    with args.output.open('xb') as stream: stream.write(data); stream.flush(); os.fsync(stream.fileno())
    descriptor = os.open(args.output.parent, os.O_RDONLY | os.O_DIRECTORY)
    try: os.fsync(descriptor)
    finally: os.close(descriptor)
    actual = time.monotonic()-started
    print(json.dumps({'output': str(args.output), 'sha256': hashlib.sha256(data).hexdigest(),
                      'actual_postwrite_wall_s': actual, 'within20s': actual <= 20, 'provider_eligible': False}))
    return 0 if actual <= 20 else 1


if __name__ == '__main__': raise SystemExit(main())
