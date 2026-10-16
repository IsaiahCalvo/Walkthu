"""Persisted cumulative controls/replay budgets; use only after owner CPU release."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import time

START=time.monotonic()
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/motion-20hz-admission-external')
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
HELPER=HERE.parent/'basalt-incremental-support/execution.py'
HELPER_SHA='e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--phase',choices=['controls','replay'],required=True);args=parser.parse_args()
    receipt=HERE/'results'/('execution-'+args.phase+'.json')
    if receipt.exists():
        history=HERE/'results/history';history.mkdir(exist_ok=True)
        (history/(receipt.name+'.'+str(time.time_ns()))).write_bytes(receipt.read_bytes())
    out={'status':'pending','passed':False,'phase':args.phase,'native_qualified_positions':0}
    def save():
        temporary=receipt.with_suffix('.json.tmp');temporary.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n');temporary.replace(receipt)
    save();budget=None
    try:
        if sha(HELPER)!=HELPER_SHA:
            raise ValueError('Approved execution helper changed')
        spec=importlib.util.spec_from_file_location('approved_activity_execution',HELPER)
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        seconds=60 if args.phase=='controls'else 240
        budget=helper.Budget(HERE/'results'/('budget-'+args.phase+'.json'),seconds)
        budget.start=START;budget.attempt.update(started_monotonic_s=START,deadline_monotonic_s=START+seconds-budget.prior);budget.save()
        from public_replay import verify_method,external
        ROOT.mkdir(exist_ok=True);external(ROOT)
        out['source_freeze_sha256']=verify_method()
        if args.phase=='replay':
            controls=json.loads((HERE/'results/execution-controls.json').read_text())
            if controls.get('passed')is not True or controls.get('no_child_running')is not True or controls.get('within_budget')is not True or controls.get('source_freeze_sha256')!=out['source_freeze_sha256']:
                raise ValueError('Actual unchanged controls must pass before public data access')
            out['controls_receipt_sha256']=sha(HERE/'results/execution-controls.json')
        modes=['tests','controls']if args.phase=='controls'else['replay']
        for mode in modes:
            record=budget.run([PYTHON,HERE/'capped_entry.py',mode],HERE/'results'/('execution-'+budget.id+'-'+mode+'.log'),ROOT,mode,max(.01,budget.remaining()-3))
            out['commands']=budget.attempt['commands'];save()
            if record['actual_exit_code']!=0 or record['timed_out']:
                raise RuntimeError('Actual fixed child failed: '+mode)
        if out['source_freeze_sha256']!=verify_method():
            raise ValueError('Method changed during execution')
        if args.phase=='replay':
            replay=HERE/'results/public-replay.json';result=json.loads(replay.read_text())
            out.update(aggregate_sha256=sha(replay),aggregate_passed=result.get('passed'))
            if result.get('passed')is not True:
                raise ValueError('Actual replay aggregate did not complete')
        out['status']='complete'
    except Exception as error:
        out.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands']=budget.attempt['commands']
            try:
                budget.close(out['status']);out.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
            except Exception as error:
                out.update(status='failed',finalization_failure=str(error),no_child_running=budget.attempt['no_child_running'])
            out.update(budget_ledger=str(budget.path),budget_ledger_sha256=sha(budget.path))
        out['passed']=out['status']=='complete'and out.get('within_budget')is True and out.get('no_child_running')is True
        save()
    print(json.dumps({key:out.get(key)for key in ['status','passed','cumulative_wall_s','no_child_running']}))
    return 0 if out['passed']else 1


if __name__=='__main__':
    raise SystemExit(main())
