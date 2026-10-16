"""MIT. Bounded post-seal projection of rounded solver logs; never pose scoring."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path


def pin(path, cap):
    if path.is_symlink() or not path.is_file() or path.stat().st_size > cap:
        raise ValueError('input-cap')
    data = path.read_bytes()
    if len(data) > cap:
        raise ValueError('input-cap')
    return data, {'path': str(path), 'bytes': len(data),
                  'sha256': hashlib.sha256(data).hexdigest()}


def project(rows):
    if len(rows) != 310 or [r['source_index'] for r in rows] != list(range(310)):
        raise ValueError('fixed310-denominator')
    counts = Counter()
    maximum = []
    for row in rows:
        finish, steps = row['actual_finish'], row['steps']
        if finish is None:
            if steps:
                raise ValueError('warmup-steps')
            counts['warmup'] += 1
            continue
        if (len(steps) != finish['iterations'] or
                sum(s['outcome'] != 'ACCEPTED' for s in steps) != finish['rejected_iterations']):
            raise ValueError('observer-step-parity')
        category = ('converged' if finish['converged'] else
                    'maximum_damping' if finish['source_reason'] else 'budget_exhausted')
        counts[category] += 1
        for step in steps:
            counts['step_' + step['outcome'].lower()] += 1
            for field in ['after_error', 'f_diff', 'l_diff', 'relative_decrease',
                          'step_norminf', 'lambda_before_update']:
                if step[field]['finite'] is not True or step[field]['value'] is None:
                    raise ValueError('nonfinite-rounded-metric')
            if step['outcome'] != 'ACCEPTED':
                if step['l_diff']['value'] <= 0:
                    counts['nonpositive_predicted_decrease_trials'] += 1
                if step['f_diff']['value'] < 0:
                    counts['cost_increasing_trials'] += 1
                elif step['f_diff']['value'] == 0:
                    counts['rounded_zero_decrease_trials'] += 1
                if step['step_norminf']['value'] < 1e-4:
                    counts['small_unaccepted_trials'] += 1
        if category == 'maximum_damping':
            maximum.append({'source_index': row['source_index'], 'actual_finish': finish,
                            'rounded_steps': steps})
    return {'source_frames': 310, 'counts': dict(sorted(counts.items())),
            'maximum_damping_frames': maximum,
            'rounded_scalar_logs_only': True, 'physical_accuracy': None,
            'provider_recovery_authorized': False}


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument('--trace-root', type=Path, required=True)
    cli.add_argument('--receipt-sha256', required=True)
    cli.add_argument('--output', type=Path, required=True)
    args = cli.parse_args()
    data, receipt_pin = pin(args.trace_root / 'receipt.json', 2 * 1024**2)
    if receipt_pin['sha256'] != args.receipt_sha256:
        raise ValueError('caller-seal')
    receipt = json.loads(data)
    if (receipt['passed'] is not True or receipt['source_unchanged'] is not True or
            receipt['remaining_owned'] != [] or receipt['elapsed_s'] >= 600):
        raise ValueError('terminal-success-required')
    result = {'source_receipt': receipt_pin, 'ground_truth_read': False,
              'no_pose_or_vector_projection': True, 'methods': {}, 'inputs': []}
    for name in ['tracking240', 'exploratory480']:
        report_data, report_pin = pin(args.trace_root / name / 'report.json', 2 * 1024**2)
        report = json.loads(report_data)
        if (report['status'] != 'completed-debug-causal-prefix' or
                report['numerical_parity_matches'] != 310 or report['disposed'] is not True):
            raise ValueError('actual-parity-retirement')
        data, metrics_pin = pin(args.trace_root / name / 'actual-step-metrics.jsonl', 16 * 1024**2)
        result['inputs'] += [report_pin, metrics_pin]
        result['methods'][name] = project([json.loads(line) for line in data.splitlines()])
    args.output.write_text(json.dumps(result, indent=2) + '\n')


if __name__ == '__main__':
    main()
