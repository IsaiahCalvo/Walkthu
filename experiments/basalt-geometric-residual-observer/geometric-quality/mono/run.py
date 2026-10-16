"""MIT. Fixed4x601 exact sealed tapes; two frozen policies, no image/GT frontend run."""
import time
START=time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import uuid
HERE=Path(__file__).resolve().parent
from owned_runner import Runner
from evaluate import evaluate,compare
BASE=Path('/workspace/scratch/basalt-geometric-residual-observer-external')
BUILD=BASE/'mono-quality-backend-v1/receipt.json'
OUTPUT=Path('/tmp/walkthu-basalt-geometric-quality-replay-v1')
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
NODE_SHA='fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'
HOST=Path('/workspace/scratch/basalt-incremental-support-external/host-f659e80b288c4f629aec472b295bc35b/host.js')
HOST_SHA='8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223'
PROVIDER=Path('/workspace/scratch/indoor-basalt-original-long-run/experiments/basalt-frontend-pipeline/rolling/provider.ts')
PROVIDER_SHA='4d5fdd5c6bb8907b24bc316cba4df5a6447e34e41fc366f1574d03f185d35099'
OLD_MODULE='659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'

def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
    return h.hexdigest()

def reconcile_case(entry,output):
    path=Path(str(output)+'.case.json')
    if path.exists():
        record=json.loads(path.read_bytes())
        if type(record.get('emitted')) is not int or not 0<=record['emitted']<=601:raise ValueError('case receipt count invalid')
        entry.update(case_receipt_sha256=sha(path),case_receipt=record,emitted_queries=record['emitted'],status=record['status'],partial_count_unknown=False)
        return
    entry.update(status='failed-terminal-receipt-unavailable',partial_count_unknown=True,emitted_queries_is_lower_bound=True)
    progress=Path(str(output)+'.progress.json')
    try:
        record=json.loads(progress.read_bytes())
        if type(record.get('emitted')) is not int or not 0<=record['emitted']<=601:raise ValueError('progress count')
        entry.update(emitted_queries=record['emitted'],partial_count_unknown=False,progress_receipt_sha256=sha(progress),progress_count_is_last_durable_lower_bound=True)
    except (OSError,ValueError,TypeError):pass


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--cpu',required=True,type=int);parser.add_argument('--build-sha256',required=True)
    args=parser.parse_args();os.sched_setaffinity(0,{args.cpu})
    if OUTPUT.exists() or any(p.is_symlink() or (p/'.git').exists() for p in (OUTPUT,*OUTPUT.parents)):raise ValueError('fresh dedicated output required')
    OUTPUT.mkdir()
    result={'schema':'walkthu-geometric-quality-mono-actual-v1','status':'pending','commands':[],
        'budget_s':900,'cpu_affinity':[args.cpu],'shared_host_contention':True,'expected_queries':2404,'emitted_queries':0,
        'cases':[{'runtime':runtime,'method':case,'status':'not-executed','expected_queries':601,'emitted_queries':0} for runtime in ('native','wasm') for case in ('basalt-nominal','jsfeat-nominal')],
        'reference_or_image_rows_read':False,'new_frontend_execution':False,'thresholds_retuned':False,'native_qualified_positions':0}
    runner=Runner(OUTPUT,START,900,result);runner.save();configs=[]
    try:
        if sha(BUILD)!=args.build_sha256:raise ValueError('expected actual build receipt required')
        build=json.loads(BUILD.read_bytes());plan=json.loads((HERE/'plan.json').read_bytes())
        if build['status']!='passed' or build['compiled_artifacts_complete'] is not True or build['no_child_running'] is not True:raise ValueError('complete clean observed build required')
        guarded={str(NODE):NODE_SHA,str(HOST):HOST_SHA,str(PROVIDER):PROVIDER_SHA,str(BUILD):args.build_sha256}
        for p in HERE.iterdir():
            if p.is_file() and p.suffix in {'.py','.json','.md','.cjs','.mjs'}:guarded[str(p)]=sha(p)
        for p in HERE.parent.iterdir():
            if p.is_file() and p.suffix in {'.py','.json','.md'}:guarded[str(p)]=sha(p)
        for p,d in plan['source_metadata_pins'].items():guarded[p]=d
        for case in plan['cases']:
            for field in ('abi_tape','original_raw_output'):guarded[case[field]['path']]=case[field]['sha256']
        for field in ('calibration','config'):
            item=plan['runtime_context'][field];guarded[item['path']]=item['sha256']
        for artifact in build['artifacts'].values():guarded[artifact['path']]=artifact['sha256']
        for p,d in build['observed_native_dynamic_libraries'].items():guarded[p]=d
        def verify():
            for p,digest in guarded.items():
                if sha(p)!=digest:raise ValueError('frozen-input-changed:'+p)
        verify();result['build_receipt_sha256']=args.build_sha256;result['input_pins_sha256']=guarded
        for entry in result['cases']:
            runtime=entry['runtime'];case=next(c for c in plan['cases'] if c['name']==entry['method'])
            artifact=build['artifacts']['support-native' if runtime=='native' else 'reactor.wasm']
            directory=OUTPUT/(runtime+'-'+entry['method']);directory.mkdir()
            provider=PROVIDER.read_text()
            if provider.count(OLD_MODULE)!=1:raise ValueError('exact provider artifact boundary')
            derived=provider.replace(OLD_MODULE,artifact['sha256'],1)
            if derived.replace(artifact['sha256'],OLD_MODULE,1)!=provider:raise ValueError('provider body changed')
            provider_file=directory/'provider.ts';provider_file.write_text(derived)
            config={'runtime':runtime,'method':entry['method'].split('-')[0],'tape':case['abi_tape']['path'],'tapeSha256':case['abi_tape']['sha256'],
                'artifact':artifact['path'],'artifactSha256':artifact['sha256'],'host':str(HOST),'hostSha256':HOST_SHA,
                'provider':str(provider_file),'providerSha256':sha(provider_file),'ownerToken':uuid.uuid4().hex,
                'calibration':plan['runtime_context']['calibration']['path'],'config':plan['runtime_context']['config']['path'],
                'processing':plan['image_processing_identity'],'output':str(directory/'raw.jsonl')}
            config_file=directory/'configuration.json';config_file.write_text(json.dumps(config,indent=2)+'\n');configs.append(config)
            verify();entry['status']='running';runner.save()
            try:runner.run([NODE,'--max-old-space-size=512','--experimental-strip-types',HERE/'tape-case.mjs',config_file],runtime+'-'+entry['method'],240)
            finally:
                reconcile_case(entry,config['output'])
                result['emitted_queries']=sum(c['emitted_queries'] for c in result['cases']);runner.save()
        result['all_candidates_terminal_before_comparison']=True
        for config,entry in zip(configs,result['cases']):entry['quality']=evaluate(config,entry['case_receipt'],BUILD,args.build_sha256)
        result['comparisons']={}
        for case in plan['cases']:
            native=OUTPUT/('native-'+case['name'])/'raw.jsonl';wasm=OUTPUT/('wasm-'+case['name'])/'raw.jsonl'
            result['comparisons'][case['name']]={'native_vs_wasm':compare(native,wasm),'native_vs_old659':compare(native,case['original_raw_output']['path'],old=True),'wasm_vs_old659':compare(wasm,case['original_raw_output']['path'],old=True)}
        if any(c['source_identity_mismatches'] or c['missing'] or c['finite_pose_pairs']!=601 for v in result['comparisons'].values() for c in v.values()):raise ValueError('full exact source/finite-pose comparison coverage')
        verify();result.update(status='passed',source_inputs_unchanged=True,all601_denominators_retained=True,
            geometric_model_eligibility_is_not_physical_qualification=True)
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error))
    finally:
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands']);result['within_budget']=time.monotonic()-START<=900
        if not result['no_child_running'] or not result['within_budget']:result['status']='failed'
        result['missing_queries_upper_bound']=2404-result['emitted_queries'];result['emitted_queries_is_lower_bound']=any(c.get('emitted_queries_is_lower_bound') for c in result['cases']);runner.save();wall=time.monotonic()-START
        print(json.dumps({'status':result['status'],'post_primary_publication_wall_s_lower_bound':wall,'budget_s':900,'emitted_queries':result['emitted_queries'],'missing_queries_upper_bound':result['missing_queries_upper_bound'],'no_child_running':result['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=900 else 1

if __name__=='__main__':raise SystemExit(main())
