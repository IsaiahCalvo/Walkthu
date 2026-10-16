"""MIT. One fixed batch, exact fresh artifact context, scalar aggregates only in Git."""
import time
START=time.monotonic()
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import re
import sys
import uuid
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
sys.path.insert(0,str(PARENT))
from owned_runner import Runner
from verify_runtime_context import check
from decode import decode
from fixtures import bounded_source,intervene,CASES

BASE=Path('/workspace/scratch/basalt-geometric-residual-observer-external')
HOST=Path('/workspace/scratch/basalt-incremental-support-external/host-f659e80b288c4f629aec472b295bc35b/host.js')
HOST_SHA='8a409cb4771d51ea11e098576ae8dbd0b59d09a8e594d27302de284c1e93e223'
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
OLD_BASELINE=Path('/workspace/scratch/basalt-incremental-support-external/runs/8615f266-6fbe-4440-a3f4-1c839d0deaa6/stereo-output.jsonl')
OLD_BASELINE_SHA='0d5525f058a061f1687ee1fa1f952c8436d1bd40097fb3a34ca4557cd5d71ce9'


def sha(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
    return h.hexdigest()


def bounded_json(path,cap=4*1024*1024):
    if path.is_symlink() or not path.is_file() or not 0<path.stat().st_size<=cap:raise ValueError('Regular bounded metadata')
    return json.loads(path.read_bytes())


class RuntimeRunner(Runner):
    def remaining(self):
        # Reuse proven ownership/cleanup unchanged; its fixed60s build reserve
        # becomes10s here. The actual outer whole limit remains120s.
        return super().remaining()+50
    def capacity(self):
        value=super().capacity()
        history=BASE/'negative-b2a47f351a3a47ac9e8d82a1cdb02e07'
        previous=sum(p.stat().st_size for p in history.rglob('*') if p.is_file())
        if value['bytes']+previous>1024*1024*1024:raise RuntimeError('Combined retained negative history cap')
        value['previous_failed_artifact_bytes']=previous
        return value


def digest_map(paths):return {str(p):sha(p) for p in paths}


def compare_poses(a,b):
    maximum_position=maximum_quaternion=0.;pairs=0;category_mismatches=0
    for x,y in zip(a,b):
        if x['target_ns']!=y['target_ns']:raise ValueError('Cross-runtime/reference target mismatch')
        category_mismatches+=any(x[field]!=y[field] for field in ('finite','synthetic_support_eligible'))
        for field in ('position','quaternion_wxyz'):
            category_mismatches+=(x[field] is None)!=(y[field] is None)
            if x[field] is not None and y[field] is not None:
                delta=max(abs(i-j) for i,j in zip(x[field],y[field]))
                if field=='quaternion_wxyz':
                    delta=min(delta,max(abs(i+j) for i,j in zip(x[field],y[field])));maximum_quaternion=max(maximum_quaternion,delta)
                else:maximum_position=max(maximum_position,delta)
        pairs+=1
    return {'paired_queries':pairs,'full80_coverage':len(a)==len(b)==80,'category_mismatches':category_mismatches,
        'maximum_position_component_difference_authored_m':maximum_position if pairs else None,
        'maximum_sign_invariant_quaternion_component_difference':maximum_quaternion if pairs else None,
        'physical_accuracy_claim':False}


def aggregate(path,targets,context):
    phases={phase:{'packets':0,'complete_packets':0,'retained_keys':0,'stored_current':0,'finite_count':0,'sse_px2':0.,'sse_complete':True,
        'maximum_norm_px':None,'norm_bin_counts':[0]*10,'statuses':{},'older_host_finite':0,'host_self_finite':0,
        'older_host_sse_px2':0.,'older_host_sse_complete':True,'older_host_maximum_norm_px':None,'older_host_norm_bin_counts':[0]*10} for phase in ('pre','post')}
    result={'emitted_queries':0,'expected_queries':80,'missing_queries':80,'metadata_complete':0,'pre_intervention_synthetic_eligible':0,
        'intervention_synthetic_eligible':0,'diagnostic_unavailable':0,'phases':phases,'intervention_phases':json.loads(json.dumps(phases)),
        'native_qualified_positions':0,'qualification':'diagnostic-only','candidate_before60':False}
    poses=[]
    for index,line in enumerate(path.open('rb')):
        if index>=80 or len(line)>2*1024*1024:raise ValueError('Bounded unique query rows')
        row=json.loads(line)
        if row.get('target_ns')!=str(targets[index]) or row.get('native_qualified_position') is not False:raise ValueError('Target/authority mismatch')
        ext=row.get('current_observation_reprojection');packet=decode(json.dumps(ext) if ext is not None else None)
        if ext is not None:
            sealed=row['source_support_observer']
            expected={field:sealed.get(field) for field in ('target_ns','consumed_raw_imu_ns','source_clock','clock_epoch','frame_epoch','local_instance_epoch','source_emission_revision','reactor_handle')}
            decode(json.dumps(ext),expected)
            for field in ('calibration','config'):
                if packet[field+'_sha256']!=context[field]['sha256']:raise ValueError('Actual diagnostic context mismatch')
            if packet['image_processing_identity']!=context['image_processing_identity']:raise ValueError('Actual processing identity mismatch')
        result['emitted_queries']+=1;result['metadata_complete']+=packet['metadata_complete']
        result['diagnostic_unavailable']+=not packet['available']
        eligible=row.get('synthetic_support_eligible')
        if type(eligible) is not bool:raise ValueError('Explicit old support status')
        result['pre_intervention_synthetic_eligible' if index<60 else 'intervention_synthetic_eligible']+=eligible
        poses.append({'target_ns':row['target_ns'],'position':row['position'],'quaternion_wxyz':row['quaternion_wxyz'],
            'synthetic_support_eligible':eligible,'finite':row['finite']})
        for phase in ('pre','post'):
            p=packet.get(phase)
            if p is None:continue
            for scope in [phases,*([result['intervention_phases']] if index>=60 else [])]:
                out=scope[phase];out['packets']+=1;out['complete_packets']+=p['metadata_complete'];out['retained_keys']+=p['retained_keys'];out['stored_current']+=p['stored_current_among_retained']
                moment=p['all'];out['finite_count']+=moment['finite_count'];out['sse_complete']&=moment['sse_complete']
                if moment['sse_px2'] is not None:out['sse_px2']+=moment['sse_px2']
                if moment['maximum_norm_px'] is not None:out['maximum_norm_px']=max(out['maximum_norm_px'] or 0,moment['maximum_norm_px'])
                out['norm_bin_counts']=[a+b for a,b in zip(out['norm_bin_counts'],moment['norm_bin_counts'])]
                for status,count in p['statuses'].items():out['statuses'][status]=out['statuses'].get(status,0)+count
                out['older_host_finite']+=p['older_host']['finite_count'];out['host_self_finite']+=p['host_self']['finite_count']
                older=p['older_host'];out['older_host_sse_complete']&=older['sse_complete']
                if older['sse_px2'] is not None:out['older_host_sse_px2']+=older['sse_px2']
                if older['maximum_norm_px'] is not None:out['older_host_maximum_norm_px']=max(out['older_host_maximum_norm_px'] or 0,older['maximum_norm_px'])
                out['older_host_norm_bin_counts']=[a+b for a,b in zip(out['older_host_norm_bin_counts'],older['norm_bin_counts'])]
    result['missing_queries']=80-result['emitted_queries'];result['candidate_before60']=result['pre_intervention_synthetic_eligible']>0
    for scope in (phases,result['intervention_phases']):
        for out in scope.values():
            if not out['sse_complete'] or not math.isfinite(out['sse_px2']):out['sse_px2']=None
            out['rmse_px']=math.sqrt(out['sse_px2']/out['finite_count']) if out['sse_px2'] is not None and out['finite_count'] else None
            if not out['older_host_sse_complete'] or not math.isfinite(out['older_host_sse_px2']):out['older_host_sse_px2']=None
            out['older_host_rmse_px']=math.sqrt(out['older_host_sse_px2']/out['older_host_finite']) if out['older_host_sse_px2'] is not None and out['older_host_finite'] else None
    return result,poses


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--build-receipt-sha256',required=True);parser.add_argument('--build-receipt',type=Path,required=True);args=parser.parse_args()
    os.sched_setaffinity(0,{3});output=BASE/('negative-'+uuid.uuid4().hex);output.mkdir()
    result={'schema':'walkthu-geometric-fixed-negatives-actual-v1','status':'pending','commands':[],'budget_s':120,
        'runtime_context':None,'expected_queries':640,'cases':{r:{c:{'status':'not-executed','expected_queries':80,'emitted_queries':0,'missing_queries':80} for c in CASES} for r in ('native','wasm')},
        'source_qualification':'authored simulation known regression and explicit interventions','native_qualified_positions':0,
        'ground_truth_or_reference_labels_opened':False,'threshold_tuning':False,'cpu_affinity':[3],'shared_host_contention':True}
    runner=RuntimeRunner(output,START,120,result);runner.save();poses={}
    try:
        pins=bounded_json(HERE/'pins.json');source={str(HERE/name):digest for name,digest in pins['files'].items()}
        if any(sha(name)!=digest for name,digest in source.items()):raise ValueError('Negative source changed')
        plan=bounded_json(PARENT/'negative-plan.json');fixed=plan['fixed_cached_input'];receipt=args.build_receipt
        if receipt not in (BASE/'backend-v1/receipt.json',BASE/'backend-continuation-v1/receipt.json'):raise ValueError('Exact fresh build receipt path')
        calibration=Path(fixed['calibration_path']);config=Path(fixed['config_path']);processing='existing-authored-stereo-unmodified-image-coordinates'
        result['runtime_context_verification']=check(receipt.read_bytes(),args.build_receipt_sha256,calibration,config,processing)
        build=bounded_json(receipt);context=build['runtime_context'];result['runtime_context']=context
        for name,value in build['artifacts'].items():
            if sha(value['path'])!=value['sha256']:raise ValueError('Fresh actual artifact changed')
        if not build.get('no_child_running') or not build.get('actual_header_closure_unchanged') or not build.get('original_inputs_unchanged'):raise ValueError('Compiled closure incomplete')
        header=bounded_json(BASE/'backend-v1/precompile-header-pins.json')
        if any(sha(name)!=digest for name,digest in header.items()):raise ValueError('Actual header/source closure changed')
        original=bounded_json(BASE/'backend-v1/legacy-current-inputs.json')
        if any(sha(name)!=digest for name,digest in original.items()):raise ValueError('Cached source/object/library closure changed')
        old_freeze=PARENT.parent/'basalt-incremental-support/runtime-freeze.json'
        if sha(old_freeze)!='b2231f21c80c2e99f738e5d249e02342d021ffa3e4410cd44b643953abfa24b5':raise ValueError('Prior actual runtime receipt changed')
        loaded={}
        for line in (receipt.parent/'actual-native-loader-trace.log').read_text().splitlines():
            matches=re.findall(r'(/[^\s()]+)',line)
            for name in matches:
                path=Path(name)
                if not path.is_file():raise ValueError('Actual loader path missing')
                digest=sha(path)
                expected=original.get(name) or original.get(str(path.resolve()))
                if expected is None:
                    # The prior observed runtime freeze pins the same runtime
                    # libraries separately from compiler header closure.
                    old=bounded_json(old_freeze)
                    values=old.get('files',old.get('files_sha256',{}))
                    if type(values) is dict:expected=values.get(name) or values.get(str(path.resolve()))
                if expected!=digest:raise ValueError('Actual native loaded library lacks unchanged prior pin: '+name)
                loaded[name]=digest
        if not loaded:raise ValueError('Actual native loader closure empty')
        result['actual_native_loaded_libraries_sha256']=loaded
        result['fresh_compiled_closure']={'actual_header_files':len(header),'artifacts':build['artifacts'],'build_receipt_sha256':args.build_receipt_sha256,'all_build_commands_passed':all(c['status']=='passed' for c in build['commands'])}
        if not result['fresh_compiled_closure']['all_build_commands_passed']:raise ValueError('Actual compiler command failure')
        repo=PARENT.parent.parent
        transitive={repo/name:digest for name,digest in plan['original_causal_transport_sources'].items()}
        # Current bytes are sealed before any input rows or helper import.
        for name in ('experiments/basalt-incremental-support/client.mjs','experiments/basalt-vio-reactor/client.mjs'):
            transitive[repo/name]=sha(repo/name)
        transitive[HOST]=HOST_SHA
        transitive[NODE]=pins['node_executable_sha256']
        if any(sha(name)!=digest for name,digest in transitive.items()):raise ValueError('Actual causal transport/host changed')
        result['transport_and_host_sha256']={str(p):h for p,h in transitive.items()}
        runner.run([sys.executable,'-B',HERE/'checks.py'],'authored-fixture-checks',10)
        event=Path(fixed['events_path'])
        if sha(event)!=fixed['events_sha256']:raise ValueError('Exact predeclared tape changed')
        m,e,targets=bounded_source(event.read_bytes());fixture_paths={};sidecars={}
        for case in CASES:
            rows,side=intervene(m,e,targets,case);p=output/(case+'.events.jsonl')
            p.write_text(''.join(json.dumps(row,separators=(',',':'))+'\n' for row in rows));fixture_paths[case]=p;sidecars[case]=side
        result['fixture_sidecars']=sidecars;result['selected_source_sha256']=sha(event);result['camera_targets_sha256']=hashlib.sha256(json.dumps(targets).encode()).hexdigest();runner.save()
        input_pins=digest_map([event,calibration,config,*fixture_paths.values()]);artifact_pins={Path(v['path']):v['sha256'] for v in build['artifacts'].values()}
        for runtime,artifact in (('native',build['artifacts']['support-native']['path']),('wasm',build['artifacts']['reactor.wasm']['path'])):
            poses[runtime]={}
            for case in CASES:
                if any(sha(name)!=digest for name,digest in {**source,**transitive,**input_pins,**artifact_pins}.items()):raise ValueError('Frozen negative input changed')
                entry=result['cases'][runtime][case];entry['status']='pending';runner.save();p=output/(runtime+'-'+case+'.jsonl')
                step_passed=False
                try:
                    runner.run([NODE,HERE/'case.cjs',runtime,fixture_paths[case],artifact,calibration,config,p,HOST],runtime+'-'+case,15)
                    step_passed=True
                except RuntimeError as error:
                    entry.update(status='failed',error=str(error))
                    record=result['commands'][-1]
                    if record.get('cleanup_complete') is not True:raise
                    # Each independent process starts fresh. Known-clean case
                    # failure is retained; it cannot suppress the other cases.
                case_receipt=Path(str(p)+'.case.json')
                if case_receipt.exists():
                    entry['case_receipt']=bounded_json(case_receipt)
                    entry['status']='passed' if step_passed and entry['case_receipt']['status']=='passed' else 'failed'
                if p.exists():
                    summary,pose=aggregate(p,targets,context);entry.update(summary);entry['output_sha256']=sha(p);entry['output_bytes']=p.stat().st_size;poses[runtime][case]=pose
                    if entry['emitted_queries']!=80:entry['status']='failed'
                runner.save()
        comparisons={}
        for case in CASES:
            a=poses.get('native',{}).get(case,[]);b=poses.get('wasm',{}).get(case,[])
            comparisons[case]=compare_poses(a,b)
        result['native_WASM_numeric_comparison']=comparisons
        # Existing diagnostic output is opened only after all new case owners
        # have terminated. It contains no truth and is never a candidate input.
        if not OLD_BASELINE.is_file() or sha(OLD_BASELINE)!=OLD_BASELINE_SHA:raise ValueError('Original saved baseline identity differs')
        old=[json.loads(line) for line in OLD_BASELINE.open('rb')][:80]
        result['original_saved_baseline_pose_comparison']={runtime:compare_poses(values.get('baseline',[]),old) for runtime,values in poses.items()}
        result['original_saved_baseline_sha256']=OLD_BASELINE_SHA
        for runtime in poses:
            baseline=poses[runtime].get('baseline',[])
            result.setdefault('fixed_prefix_equality',{})[runtime]={case:baseline[:60]==values[:60] if len(baseline)>=60 and len(values)>=60 else None for case,values in poses[runtime].items() if case!='baseline'}
        if any(sha(name)!=digest for name,digest in {**source,**transitive,**input_pins,**artifact_pins}.items()):raise ValueError('Final fixed input guard')
        result['frozen_inputs_unchanged']=True
        result['status']='passed' if all(c['status']=='passed' for runtime in result['cases'].values() for c in runtime.values()) else 'failed'
    except BaseException as error:result.update(status='failed',error=type(error).__name__+': '+str(error))
    finally:
        result['emitted_queries']=sum(c['emitted_queries'] for runtime in result['cases'].values() for c in runtime.values());result['missing_queries']=640-result['emitted_queries']
        result['no_child_running']=all(c.get('cleanup_complete') is True for c in result['commands']);result['within_budget']=time.monotonic()-START<=120
        if not result['no_child_running'] or not result['within_budget']:result['status']='failed'
        runner.save();wall=time.monotonic()-START
        print(json.dumps({'status':result['status'],'receipt':str(output/'receipt.json'),'post_publication_wall_s_lower_bound':wall,'budget_s':120,'no_child_running':result['no_child_running'],'emitted_queries':result['emitted_queries'],'expected_queries':640}))
    return 0 if result['status']=='passed' and time.monotonic()-START<=120 else 1


if __name__=='__main__':raise SystemExit(main())
