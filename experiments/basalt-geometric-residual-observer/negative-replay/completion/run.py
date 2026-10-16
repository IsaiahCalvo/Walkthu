"""MIT. Preserve both failed batches; reuse completed native rows, finish WASM."""
import time
START=time.monotonic()
import argparse
import copy
import hashlib
import json
import os
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent))
from run import RuntimeRunner,sha,bounded_json,aggregate,compare_poses,HOST,HOST_SHA,NODE,BASE,OLD_BASELINE,OLD_BASELINE_SHA
from fixtures import bounded_source,CASES
from verify_runtime_context import check

PRIOR=BASE/'negative-10d8858c7d50458285c612d5b7da0540'
PRIOR_SHA='f4c1227ab6b67fb21d088833a06872029beb6630c612014b72aaff011a46cc4e'
BUILD=BASE/'backend-continuation-v1/receipt.json'
BUILD_SHA='69051b5cf872caadf7cf881342f1815701939b437ff1b02464aa4d66bdd5f445'


class CompletionRunner(RuntimeRunner):
    def capacity(self):
        value=super().capacity()
        extra=sum(p.stat().st_size for p in PRIOR.rglob('*') if p.is_file())
        if value['bytes']+value['previous_failed_artifact_bytes']+extra>1024*1024*1024:raise RuntimeError('All historical/new negative byte cap')
        value['second_failed_artifact_bytes']=extra
        return value


def main():
    os.sched_setaffinity(0,{3});output=BASE/'negative-wasm-completion-v1';output.mkdir(exist_ok=False)
    result={'schema':'walkthu-geometric-fixed-negatives-completion-actual-v1','status':'pending','commands':[],'budget_s':300,
        'expected_queries':640,'native_qualified_positions':0,'ground_truth_or_reference_labels_opened':False,'threshold_tuning':False,
        'prior_attempts_remain_failed':True,'prior_batch_post_publication_wall_s_lower_bound':106.62385459899087,
        'first_batch_post_publication_wall_s_lower_bound':21.7890718030103,'cpu_affinity':[3],'shared_host_contention':True,
        'cases':{'native':{},'wasm':{case:{'status':'not-executed','expected_queries':80,'emitted_queries':0,'missing_queries':80} for case in CASES}}}
    runner=CompletionRunner(output,START,300,result);runner.save()
    try:
        pins=bounded_json(HERE/'pins.json')
        if any(sha(name)!=digest for name,digest in pins.items()):raise ValueError('Fixed completion source/history changed')
        prior=bounded_json(PRIOR/'receipt.json')
        if sha(PRIOR/'receipt.json')!=PRIOR_SHA or prior['status']!='failed' or prior['no_child_running'] is not True:raise ValueError('Expected original known-clean partial batch')
        if sha(BUILD)!=BUILD_SHA:raise ValueError('Actual fresh build changed')
        build=bounded_json(BUILD);context=build['runtime_context'];calibration=Path(context['calibration']['path']);config=Path(context['config']['path'])
        result['runtime_context_verification']=check(BUILD.read_bytes(),BUILD_SHA,calibration,config,context['image_processing_identity'])
        result['runtime_context']=context;result['fresh_compiled_closure']=prior['fresh_compiled_closure']
        result['original_native_loaded_libraries_sha256']=prior['actual_native_loaded_libraries_sha256']
        guard={**pins,**prior['transport_and_host_sha256'],**prior['actual_native_loaded_libraries_sha256'],
            **{v['path']:v['sha256'] for v in build['artifacts'].values()},
            **{context[n]['path']:context[n]['sha256'] for n in ('calibration','config')}}
        result['prior_artifact_inventory']={str(p):{'sha256':sha(p),'bytes':p.stat().st_size} for p in PRIOR.iterdir() if p.is_file()}
        fixture={case:PRIOR/(case+'.events.jsonl') for case in CASES}
        for case in CASES:
            entry=copy.deepcopy(prior['cases']['native'][case])
            if entry['status']!='passed' or entry['emitted_queries']!=80 or entry['metadata_complete']!=80:raise ValueError('Native reuse requires all actual complete outputs')
            p=PRIOR/('native-'+case+'.jsonl')
            if sha(p)!=entry['output_sha256'] or sha(fixture[case])!=entry['case_receipt']['fixture_sha256']:raise ValueError('Actual completed native/fixture changed')
            guard[str(p)]=entry['output_sha256'];guard[str(fixture[case])]=entry['case_receipt']['fixture_sha256']
            entry['reused_exact_completed_output']=True;entry['executed_again']=False;result['cases']['native'][case]=entry
        _,_,targets=bounded_source(fixture['baseline'].read_bytes());runner.save()
        module=build['artifacts']['reactor.wasm']['path']
        for case in CASES:
            if any(sha(name)!=digest for name,digest in guard.items()):raise ValueError('Source/context/completed output changed')
            entry=result['cases']['wasm'][case];entry['status']='pending';runner.save();path=output/('wasm-'+case+'.jsonl');passed=False
            try:
                runner.run([NODE,HERE/'case.cjs','wasm',fixture[case],module,calibration,config,path,HOST],'wasm-'+case,60);passed=True
            except RuntimeError as error:
                entry.update(status='failed',error=str(error))
                if result['commands'][-1].get('cleanup_complete') is not True:raise
            receipt=Path(str(path)+'.case.json')
            if receipt.exists():entry['case_receipt']=bounded_json(receipt)
            summary,_=aggregate(path,targets,context);entry.update(summary);entry.update(output_sha256=sha(path),output_bytes=path.stat().st_size)
            entry['status']='passed' if passed and entry.get('case_receipt',{}).get('status')=='passed' and entry['emitted_queries']==80 else 'failed'
            runner.save()
        # Pose/reference comparison occurs only after all four new owners exit.
        poses={'native':{},'wasm':{}}
        for runtime in poses:
            for case in CASES:
                path=(PRIOR if runtime=='native' else output)/(runtime+'-'+case+'.jsonl')
                summary,values=aggregate(path,targets,context);poses[runtime][case]=values
                for key in ('emitted_queries','metadata_complete','phases','intervention_phases'):
                    if summary[key]!=result['cases'][runtime][case][key]:raise ValueError('Aggregate reuse/recalculation mismatch')
        result['native_WASM_numeric_comparison']={case:compare_poses(poses['native'][case],poses['wasm'][case]) for case in CASES}
        result['fixed_prefix_equality']={runtime:{case:values['baseline'][:60]==values[case][:60] for case in CASES if case!='baseline'} for runtime,values in poses.items()}
        if sha(OLD_BASELINE)!=OLD_BASELINE_SHA:raise ValueError('Original existing output changed')
        old=[json.loads(line) for line in OLD_BASELINE.open('rb')][:80]
        result['original_saved_baseline_pose_comparison']={runtime:compare_poses(values['baseline'],old) for runtime,values in poses.items()}
        result['original_saved_baseline_sha256']=OLD_BASELINE_SHA
        if any(sha(name)!=digest for name,digest in guard.items()):raise ValueError('Final guarded bytes changed')
        for name,pin in result['prior_artifact_inventory'].items():
            if sha(name)!=pin['sha256']:raise ValueError('Old failed/partial byte history changed')
        result['frozen_inputs_unchanged']=True
        result['status']='passed' if all(c['status']=='passed' for cs in result['cases'].values() for c in cs.values()) else 'failed'
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error))
    finally:
        result['emitted_queries']=sum(c.get('emitted_queries',0) for cs in result['cases'].values() for c in cs.values());result['missing_queries']=640-result['emitted_queries']
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands']);result['within_budget']=time.monotonic()-START<=300
        if not result['no_child_running'] or not result['within_budget']:result['status']='failed'
        result['all_negative_attempt_wall_s_lower_bound']=21.7890718030103+106.62385459899087+time.monotonic()-START
        runner.save();wall=time.monotonic()-START
        print(json.dumps({'status':result['status'],'receipt':str(output/'receipt.json'),'post_publication_wall_s_lower_bound':wall,'budget_s':300,
            'all_negative_attempt_wall_s_lower_bound':21.7890718030103+106.62385459899087+wall,'emitted_queries':result['emitted_queries'],
            'expected_queries':640,'prior_attempts_remain_failed':True,'no_child_running':result['no_child_running'],'final_same_process_tail':'unmeasured'}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=300 else 1


if __name__=='__main__':raise SystemExit(main())
