"""Prospective bounded saved-support evaluation. No matcher or reference import."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import time

from saved_support import decode

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]


def sha(path):
    value = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024**2), b''):
            value.update(block)
    return value.hexdigest()


def write(path, value):
    with path.open('x') as stream:
        json.dump(value, stream, sort_keys=True, indent=2, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())


def main():
    started = time.monotonic()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    args = parser.parse_args()
    if not args.execute:
        parser.error('source preparation is not a numerical runtime lease')
    raw = (HERE/'plan.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.expected_plan_sha256:
        raise RuntimeError('externally expected guard plan differs')
    plan = json.loads(raw)
    def verify():
        for relative, pin in plan['source_sha256'].items():
            if sha(REPO/relative) != pin:
                raise RuntimeError('frozen research guard source differs')
        if time.monotonic()-started >= 50:
            raise TimeoutError('saved-support work budget exhausted')
    verify()
    base = Path('/workspace/scratch/learned-revisit-clique-guard-output-v1')
    if any(p.is_symlink() for p in (base, *base.parents)):
        raise RuntimeError('external output symlink')
    base.mkdir(exist_ok=True)
    with (base/'one-shot.claim').open('x') as claim:
        claim.write(args.expected_plan_sha256+'\n')
    predictions = Path(plan['predictions']['path']).read_bytes()
    with Path(plan['support']['path']).open('rb') as stream:
        decisions = decode(predictions, stream, plan['predictions']['sha256'], plan['support']['sha256'],
                           plan['expected_training_count'], plan['expected_query_count'])
    verify()
    # All decisions are persisted and hashed BEFORE any future benchmark-label
    # join. No reference path or label input exists in this command.
    output = base/'guard-decisions.jsonl'
    with output.open('xb') as stream:
        for decision in decisions:
            stream.write((json.dumps(decision, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode())
        stream.flush(); os.fsync(stream.fileno())
    summary = {'schema': plan['contract'], 'all_queries': len(decisions),
        'original_statuses': dict(Counter(d['guard']['original_status'] for d in decisions)),
        'guard_confidences': dict(Counter(d['guard']['confidence'] for d in decisions)),
        'candidate_guard_confidences': dict(Counter(d['guard']['confidence'] for d in decisions if d['guard']['original_status'] == 'candidate')),
        'guard_decisions_sha256': sha(output), 'guard_decisions_sealed_before_any_new_labels': True,
        'original_predictions_sha256': plan['predictions']['sha256'], 'original_support_sha256': plan['support']['sha256'],
        'reference_labels_read': False, 'extra_dtw_calls': 0, 'automatic_fix_authorized': False,
        'physical_revisit_qualified': False, 'old_false_candidates_fixed': None,
        'policy_is_development_research_not_heldout_validation': True}
    if summary['all_queries'] != 1374 or summary['original_statuses'] != plan['expected_original_statuses']:
        raise RuntimeError('original query/status denominator differs')
    write(base/'aggregate.json', summary)
    verify()
    if output.stat().st_size >= 32*1024**2:
        raise RuntimeError('bounded external decisions cap exceeded')
    receipt = {'status': 'passed', 'child_exit': 0, 'source_unchanged': True, 'all_queries': 1374,
               'aggregate_sha256': sha(base/'aggregate.json'), 'guard_decisions_sha256': summary['guard_decisions_sha256'],
               'reference_labels_read': False, 'original_classifier_rewritten': False,
               'wall_lower_bound_before_publication_s': time.monotonic()-started}
    write(base/'receipt.json', receipt)
    print(json.dumps({'receipt': str(base/'receipt.json'), 'sha256': sha(base/'receipt.json')}), flush=True)


if __name__ == '__main__':
    main()
