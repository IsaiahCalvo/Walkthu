"""Bounded actual API compilation, pure controls and TS types. No Android runtime."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import time
import zipfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
EXTERNAL = Path('/workspace/scratch/arcore-pose-api-check/execution-postfix')
PRIOR_S = 50.58990470999561
LIMIT_S = 180 - PRIOR_S
HELPER = Path('/workspace/scratch/indoor-runtime/experiments/basalt-incremental-support/execution.py')
HELPER_SHA = 'e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''): digest.update(chunk)
    return digest.hexdigest()


def main():
    start = time.monotonic()
    parser = argparse.ArgumentParser()
    parser.add_argument('--expected-plan-sha256', required=True)
    args = parser.parse_args()
    raw = (HERE / 'continuation-plan.json').read_bytes()
    if hashlib.sha256(raw).hexdigest() != args.expected_plan_sha256: raise ValueError('reviewed plan changed')
    plan = json.loads(raw)
    if sha(__file__) != plan['runner_sha256']: raise ValueError('runner changed')
    EXTERNAL.mkdir(parents=True, exist_ok=False)
    result = {'state': 'pending', 'passed': False, 'sdk_executed': False, 'hardware_qualified': False,
              'plan_sha256': args.expected_plan_sha256,
              'commands': [{'label': job['label'], 'state': 'not-executed'} for job in plan['commands']],
              'expected_controls': 63}
    receipt = EXTERNAL / 'receipt.json'
    def save(): receipt.write_text(json.dumps(result, indent=2) + '\n')
    def verify():
        if hashlib.sha256((HERE / 'continuation-plan.json').read_bytes()).hexdigest() != args.expected_plan_sha256:
            raise ValueError('plan changed during execution')
        for path, expected in plan['inputs_sha256'].items():
            if sha(path) != expected: raise ValueError('input changed: ' + path)
        for path, target in plan['jdk_symlinks'].items():
            if not Path(path).is_symlink() or os.readlink(path) != target: raise ValueError('JDK link changed')
    save()
    budget = None
    try:
        if sha(HELPER) != HELPER_SHA: raise ValueError('execution helper changed')
        spec = importlib.util.spec_from_file_location('approved_execution', HELPER)
        helper = importlib.util.module_from_spec(spec); spec.loader.exec_module(helper)
        helper.FILE_CAP = 8 * 1024 * 1024
        helper.TREE_CAP = 64 * 1024 * 1024
        helper.FREE_RESERVE = 512 * 1024 * 1024
        budget = helper.Budget(EXTERNAL / 'budget.json', LIMIT_S - (time.monotonic() - start))
        verify()
        prior = json.loads(Path(plan['prior_receipt']).read_text())
        controls = next(job for job in prior['commands'] if job['label'] == 'authored-controls')
        if prior['state'] != 'failed' or controls['actual_exit_code'] != 0 or controls['status'] != 'finished':
            raise ValueError('original failure/63-controls evidence not preserved')
        if 'authored-contracts-passed=63; ARCore-loaded=false; hardware-qualified=false' not in Path(plan['prior_controls_log']).read_text():
            raise ValueError('original control count absent')
        result['reused_controls'] = {'count': 63, 'executed_in_initial_attempt': True, 'reexecuted': False}
        result['original_failed_stage_elapsed_lower_bound_s'] = PRIOR_S
        with zipfile.ZipFile(plan['aar_path']) as archive:
            info = archive.getinfo('classes.jar')
            if info.file_size != 417611: raise ValueError('unexpected pinned classes member')
            classes = archive.read(info)
            (EXTERNAL / 'arcore-classes.jar').write_bytes(classes)
            result['arcore_classes_sha256'] = hashlib.sha256(classes).hexdigest()
        # Neither compiler nor type checker may inherit undeclared JVM startup flags.
        for key in ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS', 'JDK_JAVA_OPTIONS']: os.environ.pop(key, None)
        os.chdir(ROOT)
        for index, job in enumerate(plan['commands']):
            verify()
            result['commands'][index] = {'label': job['label'], 'state': 'started'}
            save()
            record = budget.run(job['argv'], EXTERNAL / (job['label'] + '.log'), EXTERNAL,
                                job['label'], cap_s=job['cap_s'])
            result['commands'][index] = record
            save()
            if record['status'] != 'finished': raise ValueError('failed command: ' + job['label'])
            if job['label'] == 'authored-controls':
                text = (EXTERNAL / 'authored-controls.log').read_text()
                if 'authored-contracts-passed=63; ARCore-loaded=false; hardware-qualified=false' not in text:
                    raise ValueError('exact authored control count absent')
        verify()
        result['source_tools_unchanged'] = True
        result['outputs'] = {str(p.relative_to(EXTERNAL)): sha(p) for p in EXTERNAL.rglob('*')
                             if p.is_file() and p.suffix in {'.class', '.jar'}}
        result['state'] = 'complete'
    except BaseException as failure:
        result.update(state='failed', error_type=type(failure).__name__, error=str(failure))
        if budget is not None: result['actual_helper_commands'] = budget.attempt['commands']
    finally:
        if budget is not None:
            try: budget.close(result['state'])
            except BaseException as failure:
                result.update(state='failed', close_error=str(failure))
            result['no_child_running'] = budget.attempt.get('no_child_running')
            result['budget_sha256'] = sha(EXTERNAL / 'budget.json')
        else: result['no_child_running'] = True
        result['elapsed_lower_bound_s'] = time.monotonic() - start
        result['cumulative_lower_bound_s'] = PRIOR_S + result['elapsed_lower_bound_s']
        result['passed'] = result['state'] == 'complete' and result['no_child_running'] is True and result['elapsed_lower_bound_s'] <= LIMIT_S
        save()
    post_write = time.monotonic() - start
    passed = result['passed'] and post_write <= LIMIT_S
    print(json.dumps({'passed': passed, 'state': result['state'], 'no_child_running': result['no_child_running'],
                      'post_write_elapsed_lower_bound_s': post_write, 'cumulative_lower_bound_s': PRIOR_S + post_write, 'exact_exit_tail_unmeasured': True}))
    return 0 if passed else 1


if __name__ == '__main__': raise SystemExit(main())
