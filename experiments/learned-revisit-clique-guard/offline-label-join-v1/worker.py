"""Prospective offline label join. Run only inside the independently owned cap."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import time
import types

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]


def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024**2), b''): h.update(block)
    return h.hexdigest()


def write(path, value):
    with path.open('w') as stream:
        json.dump(value, stream, sort_keys=True, indent=2, allow_nan=False)
        stream.write('\n'); stream.flush(); os.fsync(stream.fileno())


def main():
    started = time.monotonic()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--expected-plan-sha256', required=True)
    args = parser.parse_args()
    if not args.execute: parser.error('an explicit offline reference-access lease is required')
    plan_body = (HERE/'plan.json').read_bytes()
    if hashlib.sha256(plan_body).hexdigest() != args.expected_plan_sha256:
        raise RuntimeError('externally expected offline join plan differs')
    plan = json.loads(plan_body)
    def verify():
        checked = {}
        for rel, digest in plan['source_sha256'].items():
            body = (REPO/rel).read_bytes()
            if hashlib.sha256(body).hexdigest() != digest: raise RuntimeError('offline source drift')
            checked[rel] = body
        if (HERE/'plan.json').read_bytes() != plan_body: raise RuntimeError('offline plan drift')
        if time.monotonic()-started >= 160: raise TimeoutError('offline work cap exhausted')
        return checked
    checked = verify()
    output = Path(plan['output_root'])
    if any(p.is_symlink() for p in (output, *output.parents)): raise RuntimeError('output symlink')
    output.mkdir(exist_ok=True)
    with (output/'one-shot.claim').open('x') as stream: stream.write(args.expected_plan_sha256+'\n')
    state = {'status': 'pending', 'reference_access_started': False, 'reference_opened': False,
             'source_unchanged': False, 'child_exit': None}
    destination = output/'worker-state.json'
    def persist(): write(destination, state)
    persist()
    def read_input(name):
        v = plan['sealed_inputs'][name]; p = Path(v['path'])
        body = p.read_bytes()
        if len(body) != v['bytes'] or hashlib.sha256(body).hexdigest() != v['sha256']:
            raise RuntimeError('sealed all-query input drift')
        return body
    try:
        module = types.ModuleType('_offline_clique_label_projection')
        module.__file__ = str(HERE/'projection.py'); sys.modules[module.__name__] = module
        exec(compile(checked[plan['projection_source']], module.__file__, 'exec'), module.__dict__)
        labels, derivation = module.load_labels(checked[plan['reference_function_source']])
        predictions = read_input('predictions'); decisions = read_input('guard_decisions')
        prior_receipt = json.loads(read_input('guard_worker_receipt'))
        if (prior_receipt['status'] != 'passed' or prior_receipt['child_exit'] != 0 or
                prior_receipt['source_unchanged'] is not True or prior_receipt['reference_labels_read'] is not False or
                prior_receipt['guard_decisions_sha256'] != plan['sealed_inputs']['guard_decisions']['sha256']):
            raise RuntimeError('actual prior decision seal is not admitted')
        batch, guard = module.sealed_inputs(labels, predictions, decisions,
            plan['sealed_inputs']['predictions']['sha256'], plan['sealed_inputs']['guard_decisions']['sha256'],1374,171)
        # Reobserve all admitted bytes and durably publish their identity BEFORE
        # the reference factory can stat/open/read the provided trajectory.
        for name in plan['sealed_inputs']: read_input(name)
        seal = {'all_queries':1374,'training':171,'inputs':plan['sealed_inputs'],
                'reference_access_started':False,'no_new_classifier_or_guard_execution':True}
        write(output/'pre-reference-seal.json',seal)
        state.update(phase='verified-offline-reference-factory', all_new_decisions_sealed_before_reference_access=True)
        persist(); verify()
        observer_source = checked[plan['reference_open_observer_source']].decode()
        observer_function = observer_source[observer_source.index('def observed_reference_read('):observer_source.index('\ndef worker(', observer_source.index('def observed_reference_read('))]
        observer_globals = {'Path':Path}
        exec(compile(observer_function,'verified-existing-reference-open-observer','exec'),observer_globals)
        ref = plan['provided_reference']
        trajectory = observer_globals['observed_reference_read'](labels.read_cached_trajectory,batch,
            Path(ref['path']),ref['sha256'],state,persist)
        verify()
        original = labels.label_all_queries(batch,trajectory)
        projected, projected_summary = labels.projected_labels(batch,trajectory)
        prior = json.loads(checked[plan['historical_aggregate_source']])['unchanged_all_query_labels']
        if original != prior: raise RuntimeError('historical1127/22/37 labels no longer equal unchanged definition')
        aggregate, rows = module.summarize_join(batch,guard,projected,original,projected_summary)
        aggregate.update(schema=plan['schema'], guard_decisions_sha256=plan['sealed_inputs']['guard_decisions']['sha256'],
            unchanged_reference_definition_sha256=plan['source_sha256'][plan['reference_function_source']],
            reference_input_sha256=ref['sha256'], policy_thresholds_changed=False,
            guard_policy_execution_after_reference_access=False, source_derivation=derivation)
        with (output/'offline-label-join.jsonl').open('xb') as stream:
            for row in rows: stream.write((json.dumps(row,sort_keys=True,separators=(',',':'))+'\n').encode())
            stream.flush(); os.fsync(stream.fileno())
        write(output/'aggregate.json',aggregate)
        for name in plan['sealed_inputs']: read_input(name)
        if sha(Path(ref['path'])) != ref['sha256']: raise RuntimeError('reference postidentity differs')
        verify()
        state.update(status='passed',phase='terminal',source_unchanged=True,child_exit=0)
        persist()
        receipt = {'status':'passed','child_exit':0,'source_unchanged':True,
            'aggregate_sha256':sha(output/'aggregate.json'),'raw_join_sha256':sha(output/'offline-label-join.jsonl'),
            'all_queries':1374,'reference_access_started':state['reference_access_started'],
            'all_guard_decisions_sealed_before_reference_access':True,
            'wall_lower_bound_before_publication_s':time.monotonic()-started}
        write(output/'receipt.json',receipt)
        print(json.dumps({'receipt':str(output/'receipt.json'),'sha256':sha(output/'receipt.json')}),flush=True)
        return 0
    except BaseException as e:
        state.update(status='failed',child_exit=1,error_type=type(e).__name__,error=str(e));persist()
        raise


if __name__ == '__main__': raise SystemExit(main())
