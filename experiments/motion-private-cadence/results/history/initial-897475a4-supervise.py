"""One bounded private-contract/prefix audit; component cost retained, no trial tuning."""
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
EXTERNAL=Path('/workspace/scratch/motion-private-cadence-external')
HELPER=REPO/'experiments/basalt-incremental-support/execution.py'
HELPER_SHA='e0959936ad8d0004f1d914f3afcc53ab77a47c16dba4af550b8391f5df256855'
PYTHON='/workspace/scratch/rgbd-odometry-venv/bin/python'
sha=lambda path:hashlib.sha256(Path(path).read_bytes()).hexdigest()
MODES=['build','types','authored','private','prepare-prefix','compare-prefix']


def verify():
    frozen=json.loads((HERE/'method-freeze.json').read_text())
    for name,digest in frozen['sources_sha256'].items():
        path=REPO/name
        if Path(name).is_absolute()or'..'in Path(name).parts or path.is_symlink()or not path.resolve().is_relative_to(REPO)or sha(path)!=digest:
            raise ValueError('Exact method source changed')
    for name,digest in frozen['tool_entries_sha256'].items():
        if sha(Path(name))!=digest:raise ValueError('Exact approved tool entry changed')
    for name,digest in frozen['original_component_evidence_sha256'].items():
        if Path(name).name!=name or sha(RESULTS/name)!=digest:raise ValueError('Original component evidence changed')
    if sha(HELPER)!=HELPER_SHA:raise ValueError('Approved process helper changed')
    return frozen,sha(HERE/'method-freeze.json')


def capacity():
    total=0
    for root in [EXTERNAL,RESULTS]:
        for path in root.rglob('*'):
            if path.is_symlink():raise ValueError('Artifact symlink rejected')
            if path.is_file():
                length=path.stat().st_size
                if length>32*1024*1024:raise ValueError('Artifact file cap')
                total+=length
    if total>128*1024*1024:raise ValueError('Combined method artifact cap')
    return total


def check_build(frozen):
    built=json.loads((RESULTS/'private-build.json').read_text())
    if built.get('status')!='complete'or built.get('passed')is not True:raise ValueError('Actual build did not complete')
    for name,digest in built['consumed_sources_sha256'].items():
        if name not in frozen['sources_sha256']or frozen['sources_sha256'][name]!=digest:raise ValueError('Unexpected actual bundle source')
    allowed={'node:crypto','node:fs','node:path','node:assert/strict','node:readline'}
    for output in built['metafile']['outputs'].values():
        if any(value.get('path')not in allowed or value.get('external')is not True for value in output['imports']):
            raise ValueError('Unexpected runtime import in actual bundle')
    for name,key in [('private-audit.cjs','exact_bundle_sha256'),('public-prefix.cjs','public_prefix_bundle_sha256')]:
        if sha(EXTERNAL/name)!=built[key]:raise ValueError('Current executable bundle changed')
    return sha(RESULTS/'private-build.json')


def main():
    receipt=RESULTS/'private-method-execution.json';ledger=RESULTS/'private-method-budget.json'
    if receipt.exists()or ledger.exists():raise ValueError('One-shot method already admitted; preserve failure')
    out={'status':'pending','passed':False,'cumulative_ceiling_s':180,'private_hardware_qualification':None,
         'commands':[],'cases':{name:{'status':'not-executed'}for name in MODES}}
    def save():
        temp=receipt.with_suffix('.json.tmp');temp.write_text(json.dumps(out,indent=2,allow_nan=False)+'\n');temp.replace(receipt)
    save();budget=None
    try:
        frozen,identity=verify();out['method_freeze_sha256']=identity;save()
        spec=importlib.util.spec_from_file_location('approved_private_cadence_execution',HELPER)
        helper=importlib.util.module_from_spec(spec);spec.loader.exec_module(helper)
        prior=json.loads((RESULTS/'component-budget.json').read_text())
        original=json.loads((RESULTS/'component-execution.json').read_text())
        if (original.get('passed')is not True or original.get('no_child_running')is not True or original.get('actual_tests')!=19 or
                len(prior['attempts'])!=1 or prior['attempts'][0]['wall_s']!=33.11897131000296):
            raise ValueError('Exact actual19-test component cost required')
        seed={'budget_s':180,'original_budget_s':60,'original_component_ledger_sha256':sha(RESULTS/'component-budget.json'),
              'attempts':prior['attempts']}
        fd=os.open(ledger,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'w')as handle:json.dump(seed,handle,indent=2,allow_nan=False);handle.write('\n')
        budget=helper.Budget(ledger,180);budget.start=START
        budget.attempt.update(started_monotonic_s=START,deadline_monotonic_s=START+180-budget.prior);budget.save()
        out.update(prior_component_cost_s=budget.prior,maximum_new_wall_s=180-budget.prior);save()
        EXTERNAL.mkdir(exist_ok=True)
        if EXTERNAL.resolve()!=EXTERNAL or any((parent/'.git').exists()for parent in [EXTERNAL,*EXTERNAL.parents]):
            raise ValueError('Exact nonGit external directory required')
        for mode in MODES:
            verify();capacity()
            if mode in ['authored','private','prepare-prefix','compare-prefix']:check_build(frozen)
            if mode=='private':
                controls=json.loads((RESULTS/'private-authored.json').read_text())
                if controls.get('passed')is not True or controls.get('authored_checks')!=8:raise ValueError('Actual8authored integration checks required')
            if mode=='compare-prefix':
                preparation=RESULTS/'public-prefix-preparation.json'
                prepared=json.loads(preparation.read_text())
                if prepared.get('passed')is not True:raise ValueError('Fixed public prefix preparation failed')
                (EXTERNAL/'prefix-preparation-copy.json').write_bytes(preparation.read_bytes())
            record=budget.run([PYTHON,str(HERE/'entry.py'),mode],RESULTS/('private-method-'+budget.id+'-'+mode+'.log'),EXTERNAL,mode,max(.01,budget.remaining()-5))
            out['commands']=budget.attempt['commands'];out['cases'][mode]={'status':record['status'],'actual_exit_code':record['actual_exit_code']};save()
            if record['actual_exit_code']!=0 or record['timed_out']:raise RuntimeError('Actual fixed method child failed: '+mode)
            capacity()
        for name in ['private-authored.json','private-audit.json','public-prefix-preparation.json','public-prefix-comparison.json']:
            result=json.loads((RESULTS/name).read_text())
            if result.get('passed')is not True:raise ValueError('Actual aggregate invariant failed: '+name)
        verify();check_build(frozen);out.update(status='complete',source_unchanged=True,
            aggregate_sha256={name:sha(RESULTS/name)for name in ['private-build.json','private-authored.json','private-audit.json','public-prefix-preparation.json','public-prefix-comparison.json']})
    except Exception as error:
        out.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if budget is not None:
            out['commands']=budget.attempt['commands']
            try:
                budget.close(out['status']);out.update(cumulative_wall_s=budget.attempt['cumulative_wall_s'],new_wall_s=budget.attempt['wall_s'],
                    within_budget=budget.attempt['within_budget'],no_child_running=budget.attempt['no_child_running'])
            except Exception as error:out.update(status='failed',cleanup_failure=str(error),no_child_running=budget.attempt['no_child_running'])
            out['ledger_sha256']=sha(ledger)
        else:out.update(unadmitted_setup_wall_s=time.monotonic()-START,no_child_running=True)
        out['passed']=out['status']=='complete'and out.get('within_budget')is True and out.get('no_child_running')is True
        save()
    print(json.dumps({key:out.get(key)for key in ['status','passed','cumulative_wall_s','new_wall_s','no_child_running']}))
    return 0 if out['passed']else 1


if __name__=='__main__':raise SystemExit(main())
