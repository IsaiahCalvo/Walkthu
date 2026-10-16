"""Routine60s component-only checks. No experiment/private/public data import."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import time

START=time.monotonic()
HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
RESULTS=HERE/'results'
EXTERNAL=Path('/workspace/scratch/motion-private-cadence-component-external')
HELPER=REPO/'experiments/basalt-incremental-support/execution.py'
HELPER_SHA='e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
NODE=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
TOOLS=Path('/workspace/scratch/indoor-runtime/node_modules')
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    RESULTS.mkdir(exist_ok=True)
    receipt=RESULTS/'component-execution.json'
    if receipt.exists() or (RESULTS/'component-budget.json').exists():
        raise ValueError('Component one-shot attempt already exists; preserve failure')
    out={'status':'pending','passed':False,'expected_tests':19,'private_or_public_data_accessed':False}
    def save():
        temp=receipt.with_suffix('.json.tmp');temp.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n');temp.replace(receipt)
    save();budget=None
    try:
        if sha(HELPER)!=HELPER_SHA:raise ValueError('Approved process helper changed')
        spec=importlib.util.spec_from_file_location('approved_component_execution',HELPER)
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        budget=helper.Budget(RESULTS/'component-budget.json',60)
        budget.start=START;budget.attempt.update(started_monotonic_s=START,deadline_monotonic_s=START+60-budget.prior);budget.save()
        plan=json.loads((HERE/'component-plan.json').read_text())
        frozen=json.loads((HERE/'component-freeze.json').read_text())
        if sha(HERE/'component-freeze.json')!='f493ed93a991ced8217cab0baee0650d8f12016a576d8b761042b61a6d698f07':
            raise ValueError('Reviewed component freeze changed')
        for name,digest in frozen['files_sha256'].items():
            path=REPO/name
            if path.is_symlink() or not path.resolve().is_relative_to(REPO) or sha(path)!=digest:raise ValueError('Reviewed source changed')
        for name,digest in plan['local_source_sha256'].items():
            if Path(name).name!=name or sha(HERE/name)!=digest:raise ValueError('Routine runner source changed')
        for name,digest in plan['tool_entry_sha256'].items():
            if sha(Path(name))!=digest:raise ValueError('Exact tool entry changed')
        before_node=sha(NODE)
        out.update(component_freeze_sha256=sha(HERE/'component-freeze.json'),
                   runner_plan_sha256=sha(HERE/'component-plan.json'),node_executable_sha256=before_node)
        if not (REPO/'node_modules').is_symlink() or (REPO/'node_modules').resolve()!=TOOLS.resolve():
            raise ValueError('Exact pre-existing dependency binding required')
        EXTERNAL.mkdir(exist_ok=True)
        os.chdir(REPO/'packages/shared')
        out['cwd']=str(Path.cwd());save()
        for entry in plan['commands']:
            record=budget.run(entry['argv'],RESULTS/(entry['label']+'.log'),EXTERNAL,entry['label'],max(.01,budget.remaining()-4))
            out['commands']=budget.attempt['commands'];save()
            if record['actual_exit_code']!=0 or record['timed_out']:raise RuntimeError('Actual component child failed: '+entry['label'])
        result=json.loads((RESULTS/'component-vitest.json').read_text())
        if (result.get('success')is not True or result.get('numTotalTests')!=19 or
                result.get('numPassedTests')!=19 or result.get('numFailedTests')!=0 or result.get('numPendingTests')!=0):
            raise ValueError('Expected exactly19 actual passing tests without skips')
        for name,digest in frozen['files_sha256'].items():
            if sha(REPO/name)!=digest:raise ValueError('Component changed during check')
        for name,digest in plan['local_source_sha256'].items():
            if sha(HERE/name)!=digest:raise ValueError('Routine runner changed during check')
        for name,digest in plan['tool_entry_sha256'].items():
            if sha(Path(name))!=digest:raise ValueError('Tool entry changed during check')
        if sha(NODE)!=before_node:raise ValueError('Node changed during check')
        out.update(status='complete',actual_tests=19,source_unchanged=True,shared_typecheck_passed=True)
    except Exception as error:
        out.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands']=budget.attempt['commands']
            try:
                budget.close(out['status']);out.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],
                    within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
            except Exception as error:
                out.update(status='failed',cleanup_failure=str(error),no_child_running=budget.attempt['no_child_running'])
            out.update(ledger_sha256=sha(budget.path))
        out['passed']=out['status']=='complete'and out.get('within_budget')is True and out.get('no_child_running')is True
        save()
    print(json.dumps({key:out.get(key)for key in ['status','passed','cumulative_wall_s','actual_tests','no_child_running']}))
    return 0 if out['passed']else 1


if __name__=='__main__':
    raise SystemExit(main())
