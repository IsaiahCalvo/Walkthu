"""Single additive600s experiment, retaining the original failed cost verbatim."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import time

START = time.monotonic()
HERE = Path(__file__).resolve().parent
PYTHON = '/workspace/scratch/rgbd-odometry-venv/bin/python'
EXTERNAL = Path('/workspace/scratch/motion-20hz-admission-completion-external')
HELPER = HERE.parent/'basalt-incremental-support/execution.py'
HELPER_SHA = 'e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
sha = lambda path: hashlib.sha256(Path(path).read_bytes()).hexdigest()


def verify_completion():
    frozen = json.loads((HERE/'completion-freeze.json').read_text())
    if str(Path(sys.executable).resolve()) != frozen['interpreter_resolved'] or sha(Path(sys.executable).resolve()) != frozen['interpreter_sha256']:
        raise ValueError('Completion interpreter changed')
    for name, digest in frozen['files_sha256'].items():
        path = HERE/name
        if Path(name).is_absolute() or '..' in Path(name).parts or not path.resolve().is_relative_to(HERE.resolve()):
            raise ValueError('Completion path escapes current checkout')
        if path.is_symlink() or not path.is_file() or sha(path) != digest:
            raise ValueError('Completion source changed')
    if sha(HELPER) != HELPER_SHA:
        raise ValueError('Approved execution helper changed')
    # Guard the actual unchanged target modules before importing any of them.
    source_path = HERE/'source-freeze.json'
    if sha(source_path) != frozen['source_freeze_sha256']:
        raise ValueError('Original source manifest changed')
    source = json.loads(source_path.read_text())
    for name, digest in source['files_sha256'].items():
        path = HERE/name
        if Path(name).is_absolute() or '..' in Path(name).parts or not path.resolve().is_relative_to(HERE.resolve()):
            raise ValueError('Original owned source escapes current checkout')
        if path.is_symlink() or not path.is_file() or sha(path) != digest:
            raise ValueError('Original source changed before import')
    references = source['reference_sources_sha256']
    if set(references) != {'experiments/activity-eligibility/activity.py', 'experiments/basalt-incremental-support/execution.py', 'experiments/basalt-vio-reactor/processes.py'}:
        raise ValueError('Original source reference whitelist changed')
    for name, digest in references.items():
        path = HERE.parents[1]/name
        if not path.resolve().is_relative_to(HERE.parents[1].resolve()) or path.is_symlink() or sha(path) != digest:
            raise ValueError('Original reference source changed before import')
    return sha(HERE/'completion-freeze.json')


def main():
    receipt = HERE/'results/execution-completion.json'
    ledger_path = HERE/'results/budget-completion.json'
    if receipt.exists() or ledger_path.exists():
        raise ValueError('One-shot completion already admitted; do not reset/retry')
    out = {'status':'pending','passed':False,'cumulative_ceiling_s':600,
           'original_failure_remains_failed':True,'native_qualified_positions':0}
    def save():
        temporary = receipt.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(out, indent=2, allow_nan=False)+'\n'); temporary.replace(receipt)
    save(); budget = None
    try:
        out['completion_freeze_sha256'] = verify_completion(); save()
        # Import only after fixed source pins are checked; helper guards processes.py itself.
        spec = importlib.util.spec_from_file_location('approved_motion_completion_execution', HELPER)
        helper = importlib.util.module_from_spec(spec); spec.loader.exec_module(helper)
        from completion import verify_original_inputs
        _, _, original_ledger = verify_original_inputs()
        original_attempts = original_ledger['attempts']
        # Preserve original attempt bytes/fields semantically; the original240s ledger is not modified.
        seed = {'budget_s':600,'origin_ledger_sha256':sha(HERE/'results/budget-replay.json'),
                'original_budget_s':240,'attempts':original_attempts}
        descriptor = os.open(ledger_path, os.O_WRONLY|os.O_CREAT|os.O_EXCL, 0o600)
        with os.fdopen(descriptor,'w') as handle:
            json.dump(seed, handle, indent=2, allow_nan=False); handle.write('\n')
        budget = helper.Budget(ledger_path,600)
        budget.start = START
        budget.attempt.update(started_monotonic_s=START,deadline_monotonic_s=START+600-budget.prior)
        budget.save()
        out.update(original_cost_s=budget.prior,maximum_new_wall_s=600-budget.prior); save()
        EXTERNAL.mkdir(exist_ok=True)
        jobs = [
            ('checkpoint-tests',[PYTHON,str(HERE/'completion_entry.py'),'checks'],20),
            ('complete-fixed-replay',[PYTHON,str(HERE/'completion_entry.py'),'complete'],None)]
        for label, argv, limit in jobs:
            cap = max(.01, budget.remaining()-5)
            if limit is not None:
                cap = min(cap,limit)
            record = budget.run(argv,HERE/'results'/('completion-'+budget.id+'-'+label+'.log'),EXTERNAL,label,cap)
            out['commands'] = budget.attempt['commands']; save()
            if record['actual_exit_code'] != 0 or record['timed_out'] or record['within_inclusive_command_cap'] is not True:
                raise RuntimeError('Actual fixed completion child failed: '+label)
        if out['completion_freeze_sha256'] != verify_completion():
            raise ValueError('Completion source changed during execution')
        from completion import verify_original_inputs
        verify_original_inputs()
        aggregate_path = HERE/'results/public-replay-completion.json'
        aggregate = json.loads(aggregate_path.read_text())
        out['aggregate_sha256'] = sha(aggregate_path)
        if aggregate.get('status') != 'complete' or aggregate.get('passed') is not True or aggregate.get('source_unchanged') is not True:
            raise ValueError('Fixed completion aggregate did not finish unchanged')
        out['status'] = 'complete'
    except Exception as error:
        out.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands'] = budget.attempt['commands']
            try:
                budget.close(out['status'])
                out.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],new_wall_s=budget.attempt['wall_s'],
                           within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
            except Exception as error:
                out.update(status='failed',finalization_failure=str(error),no_child_running=budget.attempt['no_child_running'])
            out.update(budget_ledger_sha256=sha(ledger_path),budget_ledger=str(ledger_path))
        else:
            out.update(unadmitted_setup_wall_s=time.monotonic()-START,no_child_running=True)
        out['passed'] = out['status']=='complete' and out.get('within_budget') is True and out.get('no_child_running') is True
        save()
    print(json.dumps({key:out.get(key) for key in ['status','passed','cumulative_wall_s','new_wall_s','no_child_running']}))
    return 0 if out['passed'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
