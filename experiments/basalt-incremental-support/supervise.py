"""Cumulative runtime budget, actual owned descendants, retained fixed denominators."""
import argparse,json,uuid
from pathlib import Path
from execution import Budget,sha,save_previous
from freeze import verify
from prepare import HERE,external
from plan import EXTERNAL

NAMES=['stereo','mono','empty','stereo-prefix','stereo-future','mono-empty','mono-recycled']
CONTROLS=['invalid-gyro-shape','invalid-source-valid','fractional-feature-id','fresh-owner-no-stale-packet']


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--runtime',required=True,choices=['native','node','browser'])
    parser.add_argument('--external',required=True);args=parser.parse_args()
    receipt=HERE/'results'/('execution-'+args.runtime+'.json');save_previous(receipt)
    out={'status':'pending','passed':False,'runtime':args.runtime,'cases':{name:{'status':'not-executed','expected_queries':61 if name=='stereo-prefix'else 121,'emitted_states':0}for name in NAMES},'expected_queries':787,'native_qualified_positions':0}
    out['controls']={name:{'status':'not-executed'}for name in CONTROLS}
    save=lambda:receipt.write_text(json.dumps(out,indent=2)+'\n')
    save();budget=None
    try:
        root=external(args.external)
        if root!=EXTERNAL:raise ValueError('Dedicated runtime root required')
        budget=Budget(HERE/'results'/('runtime-'+args.runtime+'-attempts.json'),120 if args.runtime=='native'else 180)
        out['attempt_id']=budget.id
        verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json');verify(HERE/'runtime-freeze.json')
        build_path=HERE/'results/build.json';built=json.loads(build_path.read_text())
        artifact=built['artifacts']['host-preparation.json'];prepared_path=Path(artifact['path'])
        if sha(prepared_path)!=artifact['sha256']:raise ValueError('Built host preparation changed')
        prepared=json.loads(prepared_path.read_text())
        if sha(prepared['bundle_path'])!=built['artifacts']['host.js']['sha256']:raise ValueError('Built host bundle changed')
        if prepared.get('status')!='completed':raise ValueError('Actual prepared host required')
        run_id=uuid.uuid4().hex;log=root/('runtime-'+args.runtime+'-'+run_id+'.log')
        command=['node',HERE/'run.cjs','--runtime',args.runtime,'--external',root,
                 '--module',built['artifacts']['reactor.wasm']['path'],'--module-sha256',built['artifacts']['reactor.wasm']['sha256'],
                 '--host',prepared['bundle_path'],'--host-sha256',prepared['bundle_sha256'],
                 '--build-receipt',build_path,'--build-receipt-sha256',sha(build_path),
                 '--preparation',prepared_path,'--preparation-sha256',sha(prepared_path)]
        record=budget.run(command,log,root,'actual-'+args.runtime,max(.01,budget.remaining()-2))
        out['command']=record
        runner=None
        for line in reversed(log.read_text().splitlines()):
            try:value=json.loads(line)
            except ValueError:continue
            if isinstance(value,dict)and'result_path'in value:
                runner=Path(value['result_path']);break
        if runner is not None:
            if not runner.resolve().is_relative_to(root):raise ValueError('Runner receipt escapes external root')
            data=json.loads(runner.read_text());out.update(runner_result=str(runner),runner_result_sha256=sha(runner),cases=data.get('cases',out['cases']),controls=data.get('controls',out['controls']))
        verify(HERE/'component-freeze.json');verify(HERE/'method-freeze.json');verify(HERE/'runtime-freeze.json')
        coverage=runner is not None and set(out['cases'])==set(NAMES)and all(value.get('status')=='completed'and value.get('emitted_states')==(61 if name=='stereo-prefix'else 121)for name,value in out['cases'].items())and set(out['controls'])==set(CONTROLS)and all(value.get('status')=='completed'and value.get('passed')is True for value in out['controls'].values())
        ok=record['exit_code']==0 and not record['timed_out']and coverage and data.get('status')=='candidates-completed-awaiting-independent-comparison'and data.get('source_unchanged')is True
        out.update(status='complete'if ok else'failed',execution_integrity_ok=bool(ok),source_and_runtime_unchanged=True)
    except Exception as error:
        out.update(status='failed',execution_integrity_ok=False,failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands']=budget.attempt['commands']
            try:
                budget.close(out['status']);out.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
                if not out['within_budget']:out.update(status='failed',execution_integrity_ok=False)
            except Exception as error:
                out.update(status='failed',execution_integrity_ok=False,no_child_running=budget.attempt['no_child_running'],within_budget=None,finalization_failure=str(error))
            out.update(budget_ledger=str(budget.path),budget_ledger_sha256=sha(budget.path))
        save()
    print(json.dumps({key:out.get(key)for key in ['status','runtime','cumulative_wall_s','no_child_running']}))
    return 0 if out.get('execution_integrity_ok')else 1


if __name__=='__main__':raise SystemExit(main())
