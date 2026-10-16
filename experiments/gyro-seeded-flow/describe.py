"""Original MIT. Terminal metadata projections only; no pose/GT scoring."""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import signal
import sys
import time

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE))
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
runner=load('iteration_runner_metadata',HERE/'run.py')
prior=load('retained_metadata_projection',HERE.parent/'jsfeat-replenishment-quota/describe-long.py')


def tape(path):
    if not path.exists():return {'present':False,'terminal_footer':False}
    if path.is_symlink() or path.stat().st_size>32*1024*1024:raise ValueError('bounded-tape')
    before=runner.sha(path);calls=0;actions={};header=None;footer=None
    with path.open('rb') as source:
        for ordinal,line in enumerate(source):
            if len(line)>1024*1024 or ordinal>10000:raise ValueError('bounded-tape-row')
            row=json.loads(line,parse_constant=lambda _:(_ for _ in ()).throw(ValueError('finite-tape')))
            if ordinal==0:
                if row.get('kind')!='header' or row.get('format')!='walkthu-basalt-abi-tape-v1':raise ValueError('tape-header')
                for name,value in row['files'].items():
                    if hashlib.sha256(value.encode()).hexdigest()!=row['fileSha256'][name]:raise ValueError('exact-WASI-strings')
                header={k:row[k] for k in ('moduleSha256','hostSha256','fileSha256')}
            elif row.get('kind')=='call' and footer is None:
                if row['ordinal']!=calls:raise ValueError('ordered-attempted-calls')
                action=row['input']['action']
                if action not in ('create','imu','camera','pump','finish','destroy'):raise ValueError('actual-wrapper-action')
                if calls==0 and action!='create':raise ValueError('create-first')
                actions[action]=actions.get(action,0)+1;calls+=1
            elif row.get('kind')=='footer' and footer is None:
                if row['callCount']!=calls:raise ValueError('attempted-count')
                footer={k:row.get(k) for k in ('status','callCount','internalHostDisposeIsNotWrapperCall')}
            else:raise ValueError('extra-or-invalid-tape-record')
    after=runner.sha(path)
    if before!=after:raise ValueError('sealed-tape-changed')
    return {'present':True,'bytes':path.stat().st_size,'sha256':before,'header':header,'attempted_calls':calls,
            'actions':actions,'terminal_footer':footer is not None,'footer':footer,
            'attempted_does_not_mean_success':True}


def main():
    cli=argparse.ArgumentParser();cli.add_argument('--directory',required=True);cli.add_argument('--receipt-sha256',required=True);cli.add_argument('--output',required=True);args=cli.parse_args()
    start=time.monotonic();os.sched_setaffinity(0,{2})
    signal.signal(signal.SIGALRM,lambda *_:(_ for _ in ()).throw(TimeoutError('metadata-deadline')));signal.alarm(30)
    root=Path(args.directory);receipt_file=root/'receipt.json'
    if runner.sha(receipt_file)!=args.receipt_sha256:raise ValueError('terminal-receipt-identity')
    receipt=json.loads(receipt_file.read_text())
    if receipt['status'] not in ('failed','completed-offline-comparison') or receipt.get('remaining_owned')!=[] or any(case.get('status')=='pending' or case.get('remaining_owned',[])!=[] for case in receipt['cases'].values()):raise ValueError('terminal-sealed-cleanup')
    result={'kind':'post-seal descriptive metadata; no new gate/accuracy or failed-run rescue','receipt_sha256':args.receipt_sha256,'upstream_passed':receipt['passed'],'ground_truth_read':False,'native_qualified_positions':0,'cases':{},'available_prefix_agreement':{},'raw_coordinates_or_poses_published':False}
    hashes,inputs={},{}
    for name,case in receipt['cases'].items():
        result['cases'][name],hashes[name],inputs[name]=prior.describe(case,root/name)
        result['cases'][name]['abi_tape']=tape(root/name/'abi-tape.jsonl')
        histogram={};maximum=None;raw=root/name/'raw.jsonl'
        if raw.exists():
            before=runner.sha(raw)
            with raw.open() as stream:
                for line in stream:
                    packet=(json.loads(line).get('output') or {}).get('source_support_observer') or {}
                    finish=packet.get('optimizer_finish')
                    if finish:
                        key=json.dumps({k:finish.get(k) for k in ('converged','terminated','iterations','rejected_iterations')},sort_keys=True,separators=(',',':'))
                        histogram[key]=histogram.get(key,0)+1
                        n=finish.get('iterations')
                        if type(n)is int:maximum=n if maximum is None else max(maximum,n)
            if runner.sha(raw)!=before:raise ValueError('sealed-raw-changed')
        result['cases'][name]['optimizer_finish_histogram']=histogram
        result['cases'][name]['maximum_reported_optimizer_attempts']=maximum
        seed_stats={'states':{},'reasons':{},'nonidentity_guesses':0,'watermark_contract_failures':0,'forward_used':0,'backward_used':0,'fallback_points':0}
        if raw.exists():
            before=runner.sha(raw)
            with raw.open() as stream:
                for line in stream:
                    row=json.loads(line);seed=row.get('gyro_seed')
                    if seed is None:continue
                    for slot,key in [('states','state'),('reasons','reason')]:
                        value=seed.get(key);seed_stats[slot][value]=seed_stats[slot].get(value,0)+1
                    for key,field in [('forward_used','forwardUsed'),('backward_used','backwardUsed'),('fallback_points','fallbackPoints')]:seed_stats[key]+=seed.get(field,0)
                    if seed.get('state')=='available':
                        if seed.get('usedFutureGyro')is not False or not(int(seed['previousNs'])<int(seed['currentNs'])==int(row['input']['source_ns'])) or not(int(seed['lastUsedGyroNs'])<=int(seed['lastReadAtOrBeforeImageNs'])<=int(seed['currentNs'])):seed_stats['watermark_contract_failures']+=1
                        identity=[1,0,0,0,1,0,0,0,1]
                        seed_stats['nonidentity_guesses']+=int(any(abs(a-b)>1e-9 for a,b in zip(seed['rotation'],identity)))
            if runner.sha(raw)!=before:raise ValueError('sealed-seed-metadata-changed')
        result['cases'][name]['gyro_seed_diagnostics']=seed_stats
    for method in runner.METHODS:
        a,b=hashes[method+'-nominal'],hashes[method+'-prefix'];count=min(len(a),len(b),101)
        differences=[i for i in range(count) if a[i]!=b[i]]
        result['available_prefix_agreement'][method]={'planned_pairs':101,'available_pairs':count,'matched':count-len(differences),'first_difference_index':differences[0]if differences else None,'missing_pairs':101-count,'official':receipt['prefix_comparisons'][method]}
    common=min(len(inputs[method+'-nominal'])for method in runner.METHODS)
    differences=[i for i in range(common)if len({inputs[method+'-nominal'][i]for method in runner.METHODS})!=1]
    result['common_available_nominal_inputs']={'count':common,'matched_across_all_methods':common-len(differences),'first_difference_index':differences[0]if differences else None,'planned_per_cell':201}
    if runner.sha(receipt_file)!=args.receipt_sha256:raise ValueError('terminal-receipt-changed')
    signal.alarm(0);result['metadata_elapsed_s']=time.monotonic()-start;result['metadata_execution_cap_s']=30;result['metadata_source_sha256']=runner.sha(__file__)
    Path(args.output).write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'cases':len(result['cases']),'elapsed_s':result['metadata_elapsed_s'],'upstream_passed':receipt['passed'],'raw_published':False}))
if __name__=='__main__':main()
