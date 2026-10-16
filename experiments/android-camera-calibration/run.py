"""Routine one-shot authored geometry checks; no native/camera/sensor inputs."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import time

START=time.monotonic()
HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
RESULTS=HERE/'results'/'continuation'
PRIOR_SPENT=7.422579542995663
STAGE_CAP=60-PRIOR_SPENT
EXTERNAL=Path('/workspace/scratch/android-camera-calibration-checks')
HELPER=REPO/'experiments/basalt-incremental-support/execution.py'
HELPER_SHA='e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
NODE='/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node'
DEPS=Path('/workspace/scratch/indoor-runtime/node_modules')
sha=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--expected-freeze-sha256',required=True);args=parser.parse_args()
    RESULTS.mkdir(exist_ok=True);receipt=RESULTS/'execution.json';ledger=RESULTS/'budget.json'
    if receipt.exists()or ledger.exists():raise ValueError('One-shot stage already admitted; retain original result')
    out={'status':'pending','passed':False,'authored_cases_expected':55,'new_stage_cap_s':STAGE_CAP,'prior_spent_lower_bound_s':PRIOR_SPENT,'cumulative_routine_cap_s':60,'commands':[],
         'native_hardware_qualification':None,'physical_position_qualification':None}
    def save():receipt.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n')
    def verify():
        data=(HERE/'source-freeze.json').read_bytes()
        if hashlib.sha256(data).hexdigest()!=args.expected_freeze_sha256:raise ValueError('Reviewed source freeze changed')
        frozen=json.loads(data)
        for name,digest in {**frozen['sources_sha256'],**frozen.get('prior_failure_evidence_sha256',{})}.items():
            path=REPO/name
            if Path(name).is_absolute()or'..'in Path(name).parts or path.is_symlink()or not path.resolve().is_relative_to(REPO)or sha(path)!=digest:raise ValueError('Frozen current source changed')
        for name,digest in json.loads((HERE/'tool-pins.json').read_text())['tool_entries_sha256'].items():
            if sha(name)!=digest:raise ValueError('Installed approved tool changed')
        if sha(HELPER)!=HELPER_SHA:raise ValueError('Approved helper changed')
    budget=None;save()
    try:
        verify();out['source_freeze_sha256']=args.expected_freeze_sha256
        spec=importlib.util.spec_from_file_location('approved_android_geometry_execution',HELPER)
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        budget=helper.Budget(ledger,STAGE_CAP);budget.start=START
        budget.attempt.update(started_monotonic_s=START,deadline_monotonic_s=START+STAGE_CAP);budget.save()
        os.environ["ESBUILD_BINARY_PATH"]=str(DEPS/"@esbuild/linux-x64/bin/esbuild")
        EXTERNAL.mkdir(exist_ok=True)
        if EXTERNAL.resolve()!=EXTERNAL or any((p/'.git').exists()for p in [EXTERNAL,*EXTERNAL.parents]):raise ValueError('External-only output required')
        bundle=EXTERNAL/'calibration.continuation.test.cjs'
        if bundle.exists():raise ValueError('Refuse stale authored bundle')
        commands=[('bundle',[str(DEPS/'esbuild/bin/esbuild'),str(HERE/'calibration.test.ts'),'--bundle','--platform=node','--format=cjs','--target=node22','--outfile='+str(bundle)]),
          ('tests',[NODE,'--test','--test-reporter=tap',str(bundle)]),('types',[NODE,str(DEPS/'typescript/bin/tsc'),'--noEmit','-p',str(HERE/'tsconfig.json')])]
        for name,command in commands:
            verify();record=budget.run(command,RESULTS/(name+'.log'),EXTERNAL,name,max(.01,budget.remaining()-5))
            out['commands']=budget.attempt['commands'];save()
            if record['actual_exit_code']!=0 or record['timed_out']:raise ValueError('Actual authored child failed: '+name)
        tap=(RESULTS/'tests.log').read_text()
        if not all(re.search(r'^# '+name+r' '+str(count)+r'$',tap,re.M)for name,count in [('tests',55),('pass',55),('fail',0),('skipped',0)]):raise ValueError('Exact55-pass zero-skip test count required')
        verify();out.update(status='complete',actual_tests=55,bundle_sha256=sha(bundle),source_unchanged=True)
    except Exception as error:out.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands']=budget.attempt['commands']
            try:
                budget.close(out['status']);out.update(new_wall_lower_bound_s=budget.attempt['wall_s'],cumulative_wall_lower_bound_s=PRIOR_SPENT+budget.attempt['wall_s'],within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
            except Exception as error:out.update(status='failed',cleanup_failure=str(error),no_child_running=budget.attempt['no_child_running'])
            out['ledger_sha256']=sha(ledger)
        out['passed']=out['status']=='complete'and out.get('within_budget')is True and out.get('no_child_running')is True
        save()
    elapsed=time.monotonic()-START
    print(json.dumps({'status':out['status'],'passed':out['passed'],'post_publication_wall_lower_bound_s':elapsed,'cumulative_wall_lower_bound_s':PRIOR_SPENT+elapsed,'no_child_running':out.get('no_child_running')}))
    if time.monotonic()-START>STAGE_CAP:
        out.update(status='failed',passed=False,post_publication_cap_failure=True);save()
    return 0 if out['passed']else 1


if __name__=='__main__':raise SystemExit(main())
