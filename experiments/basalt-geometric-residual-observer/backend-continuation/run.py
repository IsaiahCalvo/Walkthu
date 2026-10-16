"""MIT. Two remaining unchanged actions; failed original receipt stays immutable."""
import time
START=time.monotonic()
import hashlib
import json
import os
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
sys.path.insert(0,str(PARENT))
from process_runner import Runner
from build_backend import dependencies

BASE=Path('/workspace/scratch/basalt-geometric-residual-observer-external')
OLD=BASE/'backend-v1'
OUTPUT=BASE/'backend-continuation-v1'
PRIOR_WALL=512.6000133549969


def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
    return h.hexdigest()


def main():
    os.sched_setaffinity(0,{3});OUTPUT.mkdir(exist_ok=False)
    result={'schema':'walkthu-geometric-residual-backend-build-actual-v1','status':'pending','commands':[],
        'compiled_artifacts_complete':False,'budget_s':300,'prior_failed_attempt_wall_s':PRIOR_WALL,
        'original_attempt_remains_failed':True,'cpu_affinity':[3],'shared_host_contention':True,
        'data_or_candidate_or_reference_execution':False,'native_qualified_positions':0}
    runner=Runner(OUTPUT,START,300,result);runner.save()
    try:
        pins=json.loads((HERE/'pins.json').read_bytes())
        for name,digest in pins.items():
            if sha(name)!=digest:raise ValueError('Exact continuation source/history changed')
        prior=json.loads((OLD/'receipt.json').read_bytes())
        if prior['status']!='failed' or prior['commands'][-1]['name']!='wasm-reactor' or prior['commands'][-1]['timed_out'] is not True or prior['no_child_running'] is not True:raise ValueError('Expected known-clean prior timeout only')
        if any(c['status']!='passed' for c in prior['commands'][:-1]):raise ValueError('Earlier actual compile failed')
        plan=json.loads((OLD/'build-plan.json').read_bytes());result['runtime_context']=prior['runtime_context']
        compiler=next(j['command'][0] for j in plan['jobs'] if j['name']=='wasm-reactor')
        sdk=json.loads((OLD/'original-SDK-comparison.log').read_text())['SDK']
        if sha(compiler)!=sdk['compiler_sha256']:raise ValueError('Original verified WASI compiler changed')
        sources=prior['source_sha256'];headers=json.loads((OLD/'precompile-header-pins.json').read_bytes());legacy=json.loads((OLD/'legacy-current-inputs.json').read_bytes())
        cached={}
        for job in plan['jobs']:
            if job['name']=='wasm-reactor':break
            if '-o' in job['command']:
                p=Path(job['command'][job['command'].index('-o')+1]);cached[str(p)]=sha(p)
        if not cached:raise ValueError('Actual completed objects absent')
        guarded={**legacy,**sources,**headers,**cached,**pins}
        guarded[compiler]=sdk['compiler_sha256']
        result['actual_cached_artifacts_sha256']=cached
        result['prior_receipt_sha256']=sha(OLD/'receipt.json');result['actual_precompile_dependencies']=prior['actual_precompile_dependencies']
        result['completed_prior_commands']=[{k:c.get(k) for k in ('name','status','actual_exit_code','wall_s','log_sha256','cleanup_complete')} for c in prior['commands'][:-1]]
        result['completed_prior_commands_all_passed']=True
        # Preserve every partial output's exact bytes before issuing the one
        # explicitly repeated compile. Fresh outputs use the new directory.
        result['prior_artifact_inventory_sha256']={str(p):sha(p) for p in OLD.rglob('*') if p.is_file()}
        build=OUTPUT/'build';build.mkdir();commands=[]
        for name in ('wasm-reactor','wasm-link'):
            job=next(j for j in plan['jobs'] if j['name']==name);command=list(job['command'])
            command=[str(build/'wasm-reactor.o') if v==str(OLD/'build/wasm-reactor.o') else v for v in command]
            if name=='wasm-reactor':
                command[command.index('-MF')+1]=str(build/'wasm-reactor.d')
            else:command[command.index('-o')+1]=str(build/'reactor.wasm')
            commands.append((name,command,180 if name=='wasm-reactor' else 30))
        result['exact_remaining_commands']=[{'name':name,'command':command,'cap_s':cap} for name,command,cap in commands];runner.save()
        for name,command,cap in commands:
            for p,digest in guarded.items():
                if sha(p)!=digest:raise ValueError('Frozen compiler/header/cache/source changed: '+p)
            runner.run(command,name,cap)
            if name=='wasm-reactor' and dependencies(build/'wasm-reactor.d')!=dependencies(OLD/'build/wasm-reactor.pre.d'):raise ValueError('Fresh actual reactor dependencies differ')
        for p,digest in guarded.items():
            if sha(p)!=digest:raise ValueError('Final frozen input changed: '+p)
        for p,digest in result['prior_artifact_inventory_sha256'].items():
            if sha(p)!=digest:raise ValueError('Historical failed/partial bytes changed')
        for field in ('calibration','config'):
            context=result['runtime_context'][field]
            if sha(context['path'])!=context['sha256']:raise ValueError('Exact runtime context changed')
        native=OLD/'build/support-native';module=build/'reactor.wasm'
        result['artifacts']={p.name:{'path':str(p),'sha256':sha(p),'bytes':p.stat().st_size} for p in (native,module)}
        runner.run(['/usr/bin/ldd',native],'actual-native-loader-trace',10)
        result.update(status='passed',compiled_artifacts_complete=True,original_inputs_unchanged=True,
            actual_header_closure_unchanged=True,source_unchanged=True,independent_actual_artifact_review_pending=True,runtime_or_parser_controls_passed=False)
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error),compiled_artifacts_complete=False)
    finally:
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands']);result['within_budget']=time.monotonic()-START<=300
        if not result['no_child_running'] or not result['within_budget']:result.update(status='failed',compiled_artifacts_complete=False)
        result['aggregate_actual_build_attempt_wall_s_lower_bound']=PRIOR_WALL+time.monotonic()-START
        runner.save();wall=time.monotonic()-START
        print(json.dumps({'status':result['status'],'post_primary_publication_wall_s_lower_bound':wall,'budget_s':300,
            'aggregate_actual_build_attempt_wall_s_lower_bound':PRIOR_WALL+wall,'original_attempt_remains_failed':True,'no_child_running':result['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=300 else 1


if __name__=='__main__':raise SystemExit(main())
