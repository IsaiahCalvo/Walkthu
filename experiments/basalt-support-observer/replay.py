"""Execute fixed authored status controls, retain failures; never open reference."""
import argparse,copy,hashlib,json,time,uuid
from execution import Budget,save_previous,FILE_CAP,TREE_CAP,FREE_RESERVE
from pathlib import Path
from controls import CASES,transform
from analyze import summarize
from freeze import verify

HERE=Path(__file__).resolve().parent
BASE=Path('/workspace/scratch/basalt-runtime-external')


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def outside_git(path):
    result=Path(path).resolve()
    if any((p/'.git').exists()for p in [result,*result.parents]):raise ValueError('Raw events/outputs must stay outside Git')
    return result


def parse_rows(path):
    rows=[];malformed=0
    if path.exists():
        for line in path.read_text().splitlines():
            if not line.strip():continue
            try:rows.append(json.loads(line))
            except ValueError:malformed+=1
    return rows,malformed


def last_summary(path):
    if not path.exists():return None
    with path.open('rb')as source:
        source.seek(max(0,path.stat().st_size-8192));tail=source.read().decode(errors='replace')
    for line in reversed(tail.splitlines()):
        try:
            value=json.loads(line)
            if isinstance(value,dict)and'outputs'in value:return value
        except ValueError:pass
    return None


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
    run_id=uuid.uuid4().hex
    result={'run_id':run_id,'status':'pending','execution_integrity_ok':False,
            'cases':{case:{'status':'not-executed','exit_code':None,'source_camera_queries':121,'source_imu_events':1202,'unprocessed_source_camera_queries':121}for case in CASES},
            'admission_probes':{name:{'status':'not-executed','exit_code':None,'expected_preconstruction_rejection':False}for name in ['id-overflow','negative-id','fractional-clock','clock-overflow']},
            'new_sensor_download_bytes':0,'native_run_budget_s':60,'reference_read_by_candidate_or_analysis':False,
            'new_tracking_or_recovery_gate':False,'native_qualified_positions':0}
    output_path=HERE/'results/replay.json';before_path=HERE/'results/execution-before-analysis.json'
    save_previous(output_path);save_previous(before_path)
    output_path.write_text(json.dumps(result,indent=2)+'\n');before_path.write_text(json.dumps(result,indent=2)+'\n')
    verify(HERE/'source-freeze.json');verify(HERE/'method-freeze.json');runtime=verify(HERE/'runtime-freeze.json')
    result['runtime_freeze_sha256']=sha(HERE/'runtime-freeze.json')
    root=outside_git(args.external)/('run-'+run_id);root.mkdir(parents=True,exist_ok=False)
    build=json.loads((HERE/'results/build.json').read_text());binary=Path(build['binary'])
    generator=BASE/'authored-build/basalt_authored_generate';calibration=BASE/'source/data/tumvi_512_ds_calib.json';config=BASE/'source/data/tumvi_512_config.json'
    budget=Budget(HERE/'results/runtime-attempts.json',60);pending=[]
    result.update(attempt_id=budget.id,prior_attempt_wall_s=budget.prior,file_cap_bytes=FILE_CAP,artifact_tree_cap_bytes=TREE_CAP,free_disk_reserve_bytes=FREE_RESERVE)

    def run(command,label):
        log=root/(label+'-runtime.log')
        record=budget.run(command,log,root,label)
        record['external_runtime_log_sha256']=record.pop('log_sha256',None)
        return record

    def save_progress():before_path.write_text(json.dumps(result,indent=2)+'\n')

    sources={};result['generators']={}
    for mode in ['stereo','mono']:
        events=root/(mode+'-base-events.jsonl');reference=root/(mode+'-reference-not-read.jsonl')
        record=run([generator,calibration,mode,events,reference],mode+'-generate')
        record['event_file_sha256']=sha(events)if events.exists()else None
        result['generators'][mode]=record;save_progress()
        if record['exit_code']!=0 or record['timed_out']:raise RuntimeError('Fixed generator failed')
        parsed,malformed=parse_rows(events)
        if malformed or not parsed:raise ValueError('Malformed generated source')
        sources[mode]=(parsed[0],parsed[1:])
    for case in CASES:
        metadata,events=transform(*sources['stereo'if case=='nominal-stereo'else'mono'],case,run_id+':'+case)
        path=root/(case+'-events.jsonl');path.write_text('\n'.join(json.dumps(row)for row in [metadata,*events])+'\n')
        poses=root/(case+'-poses.jsonl');record=run([binary,path,calibration,config,poses],case)
        record.update(input_sha256=sha(path),output_sha256=sha(poses)if poses.exists()else None,
                      source_camera_queries=sum(row['type']=='camera'for row in events),source_imu_events=sum(row['type']=='imu'for row in events),
                      candidate_summary=last_summary(root/(case+'-runtime.log')),unprocessed_source_camera_queries=121)
        result['cases'][case]=record
        pending.append((case,poses,[row['t_ns']for row in events if row['type']=='camera'],metadata['observer_session_id']))
        save_progress();print(json.dumps({'case':case,'exit_code':record['exit_code'],'wall_s':record['wall_s'],'summary':record['candidate_summary']}),flush=True)
    # These predeclared admission controls must stop before VIO construction.
    for label in ['id-overflow','negative-id','fractional-clock','clock-overflow']:
        metadata,events=transform(*sources['mono'],'nominal-mono',run_id+':probe:'+label)
        if label in {'id-overflow','negative-id'}:
            camera=next(row for row in events if row['type']=='camera');camera['observations'][0][0][0]=2**31 if label=='id-overflow'else-1
        else:events[0]['t_ns']=events[0]['t_ns']+.25 if label=='fractional-clock'else 2**63
        path=root/(label+'-events.jsonl');path.write_text('\n'.join(json.dumps(row)for row in [metadata,*events])+'\n')
        poses=root/(label+'-poses.jsonl');record=run([binary,path,calibration,config,poses],label)
        parsed,malformed=parse_rows(poses)
        record.update(input_sha256=sha(path),emitted_rows=len(parsed),malformed_rows=malformed,
                      expected_preconstruction_rejection=record['exit_code']not in {None,0}and not record['timed_out']and not parsed and not malformed)
        result['admission_probes'][label]=record;save_progress()
    # All algorithm children terminated before descriptive analysis; no truth reader.
    result['all_candidates_exited_before_analysis']=True
    for case,poses,targets,session in pending:
        parsed,malformed=parse_rows(poses);record=result['cases'][case];record['malformed_output_rows']=malformed
        try:
            record['aggregate']=summarize(parsed,targets,session)
            record['unprocessed_source_camera_queries']=record['aggregate']['missing_output_queries']
        except (ValueError,KeyError,TypeError,OverflowError):record['aggregate_failure']='invalid-observer-output-contract'
    result['native_run_wall_s']=sum(record['wall_s']for record in budget.attempt['commands'])
    result['attempt_wall_before_finalization_s']=time.monotonic()-budget.start
    result['cumulative_wall_before_finalization_s']=budget.prior+result['attempt_wall_before_finalization_s']
    try:verify(HERE/'source-freeze.json');verify(HERE/'method-freeze.json');verify(HERE/'runtime-freeze.json');result['files_unchanged']=True
    except (ValueError,OSError):result['files_unchanged']=False
    integrity=result['files_unchanged']and budget.remaining()>=0 and all(record['expected_preconstruction_rejection']for record in result['admission_probes'].values())
    for case in result['cases'].values():
        aggregate=case.get('aggregate',{});summary=case.get('candidate_summary')or{}
        integrity=integrity and case['exit_code']==0 and not case['timed_out']and not case['malformed_output_rows']and not case.get('aggregate_failure')and aggregate.get('emitted_states')==121 and aggregate.get('missing_output_queries')==0 and aggregate.get('unexpected_output_queries')==0 and aggregate.get('duplicate_target_outputs')==0 and aggregate.get('exact_ordered_target_coverage')is True and aggregate.get('metadata_complete')==121 and aggregate.get('source_clock_frame_or_qualification_violations')==0 and aggregate.get('observer_legacy_clock_conflicts')==0 and aggregate.get('observer_emission_revised_or_unknown')==0 and summary.get('observer_callback_faults')==0 and summary.get('observer_instance_retired')is True
    budget.close('complete'if integrity else'failed')
    result['cumulative_attempt_wall_s']=budget.attempt['cumulative_wall_s'];result['no_child_running']=budget.attempt['no_child_running']
    integrity=integrity and budget.attempt['within_budget']
    result['execution_integrity_ok']=bool(integrity);result['status']='complete'if integrity else'failed'
    output_path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps({'execution_integrity_ok':bool(integrity),'native_run_wall_s':result['native_run_wall_s'],'result_sha256':sha(output_path)}))
    return 0 if integrity else 1

if __name__=='__main__':
    try:raise SystemExit(main())
    except Exception as error:
        path=HERE/'results/replay.json';result=json.loads(path.read_text())if path.exists()else{}
        result.update(status='failed',execution_integrity_ok=False,failure_type=type(error).__name__,failure=str(error))
        before=HERE/'results/execution-before-analysis.json'
        if before.exists():
            progress=json.loads(before.read_text())
            result['cases']=progress.get('cases',result.get('cases',{}));result['generators']=progress.get('generators',{})
            result['admission_probes']=progress.get('admission_probes',result.get('admission_probes',{}))
        budget=Budget.active
        if budget is not None and not budget.closed:
            try:
                budget.close('failed');result['cumulative_attempt_wall_s']=budget.attempt['cumulative_wall_s'];result['no_child_running']=True
            except Exception:result['retry_blocked_pending_budget_audit']=True
        path.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
        print(json.dumps({'status':'failed','failure_type':type(error).__name__}));raise SystemExit(1)
