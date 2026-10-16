"""Post-run descriptive support audit, not a new eligibility/scoring policy.

Only aggregate relative spans and gate counts leave the external raw directory.
No reference input, position, quaternion, absolute source time, or row is exported.
"""
import collections, hashlib, json
from pathlib import Path


def describe(path):
    rows = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    if not rows:
        return {'queries': 0}
    origin = int(rows[0]['target_ns'])
    selected = [r for r in rows if r['synthetic_support_eligible']]
    runs = []
    current = []
    for row in rows:
        if row['synthetic_support_eligible']:
            current.append(row)
        elif current:
            runs.append(current); current = []
    if current:
        runs.append(current)
    # These are individual mechanical condition counts, not observability proofs.
    gates = {
        'finite': lambda r: bool(r['finite']),
        'source_valid': lambda r: bool(r['source_valid']),
        'current_ids_at_least30': lambda r: r['current_unique_landmark_ids'] >= 30,
        'shared_ids_at_least30': lambda r: r['shared_unique_landmark_ids'] >= 30,
        'bbox_at_least0_05': lambda r: r['bbox_area_ratio'] >= .05,
        'loss_latch_clear': lambda r: not r['support_lost'],
    }
    first_loss = next((r for r in rows if r['support_lost']), None)
    return {
        'queries': len(rows),
        'source_span_seconds': (int(rows[-1]['target_ns']) - origin) / 1e9,
        'diagnostic_supported': len(selected),
        'supported_query_fraction': len(selected) / len(rows),
        'support_runs': [
            {'queries': len(run),
             'start_elapsed_source_seconds': (int(run[0]['target_ns']) - origin) / 1e9,
             'end_elapsed_source_seconds': (int(run[-1]['target_ns']) - origin) / 1e9,
             'span_seconds': (int(run[-1]['target_ns']) - int(run[0]['target_ns'])) / 1e9}
            for run in runs
        ],
        'gate_pass_query_counts': {name: sum(check(r) for r in rows) for name, check in gates.items()},
        'first_loss': None if first_loss is None else {
            'elapsed_source_seconds': (int(first_loss['target_ns']) - origin) / 1e9,
            'failed_mechanical_conditions': [name for name, check in gates.items() if not check(first_loss)],
            'current_unique_landmark_ids': first_loss['current_unique_landmark_ids'],
            'shared_unique_landmark_ids': first_loss['shared_unique_landmark_ids'],
            'bbox_area_ratio': first_loss['bbox_area_ratio'],
        },
        'current_unique_landmark_id_range': [min(r['current_unique_landmark_ids'] for r in rows), max(r['current_unique_landmark_ids'] for r in rows)],
        'shared_unique_landmark_id_range': [min(r['shared_unique_landmark_ids'] for r in rows), max(r['shared_unique_landmark_ids'] for r in rows)],
        'source_valid_and_feature_gates_after_loss': sum(
            bool(r['support_lost']) and all(gates[name](r) for name in ['finite','source_valid','current_ids_at_least30','shared_ids_at_least30','bbox_at_least0_05'])
            for r in rows),
    }


if __name__ == '__main__':
    here = Path(__file__).resolve().parent
    replay_path = here / 'results/replay.json'
    replay = json.loads(replay_path.read_text())
    output = {'analysis': 'post-run-descriptive-only-no-policy-change-no-reference-input',
              'run_id': replay['run_id'],
              'replay_sha256': hashlib.sha256(replay_path.read_bytes()).hexdigest(),
              'cases': {}}
    for name, case in replay['cases'].items():
        path = Path(case['command'][-2])
        if hashlib.sha256(path.read_bytes()).hexdigest() != case['output_sha256']:
            raise ValueError('External output changed')
        output['cases'][name] = describe(path)
    (here / 'results/support-description.json').write_text(json.dumps(output, indent=2, allow_nan=False) + '\n')
    print(json.dumps(output, indent=2))
