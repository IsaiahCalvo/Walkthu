"""One separately reviewed exact-cache native-only continuation; no public data."""
import argparse
import json
import math
import os
from pathlib import Path
import selectors
import shutil
import subprocess
import time
import uuid
import build_native as native
from controls import run_controls
from replay import durable_json
from resume_contract import (audit_post_dependencies, compilation_commands, parse_plan,
                             validate_final_ninja_log, verify_source_profile,new_compilation_evidence)

HERE = Path(__file__).resolve().parent
MAX_SECONDS = 600
POSTCHECK_RESERVE = 60
PARSER_RESERVE = 20


def run_process(command, log, deadline, cache, env, on_start):
    """Actual process boundary with durable PID and inclusive cleanup accounting."""
    started=time.monotonic(); process=None; selector=selectors.DefaultSelector(); count=0
    row={'command':command,'status':'pending','started':False,'exit_code':None,'timed_out':False,
         'termination':None,'wall_s':0,'within_budget':False}
    try:
        execute_until=deadline-4
        if time.monotonic()>=execute_until: raise ValueError('Allowance exhausted before spawn')
        if native.tree_bytes(cache)>native.MAX_BUILD_BYTES or shutil.disk_usage(cache).free<native.MAX_BUILD_BYTES:
            raise ValueError('Native output/free-space reservation unavailable')
        with log.open('xb') as stream:
            process=subprocess.Popen(command,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,start_new_session=True,env=env)
            row.update(started=True,pid=process.pid);on_start(dict(row))
            selector.register(process.stdout,selectors.EVENT_READ);last_disk=started
            while selector.get_map():
                if time.monotonic()>=execute_until:
                    row['timed_out']=True;raise ValueError('Native continuation process deadline')
                if time.monotonic()-last_disk>=1:
                    if native.tree_bytes(cache)>native.MAX_BUILD_BYTES:raise ValueError('Native output cap exceeded')
                    last_disk=time.monotonic()
                for key,_ in selector.select(.1):
                    block=os.read(key.fd,65536)
                    if not block:selector.unregister(key.fileobj);continue
                    if count+len(block)>native.MAX_LOG_BYTES:raise ValueError('Native process log cap exceeded')
                    stream.write(block);count+=len(block)
            try:code=process.wait(timeout=max(.01,execute_until-time.monotonic()))
            except subprocess.TimeoutExpired:
                row['timed_out']=True;raise ValueError('Native continuation process deadline')
        if code:raise ValueError('Native process returned nonzero: '+str(code))
        row['status']='passed'
    except Exception as error:row.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        selector.close()
        if process is not None:
            row['termination']=native.terminate_group(process);row['exit_code']=process.poll();process.stdout.close()
        row.update(log_bytes=count,log_sha256=native.sha(log) if log.is_file() else None)
        row['wall_s']=time.monotonic()-started;row['within_budget']=time.monotonic()<=deadline
        row['no_children_remaining']=not row['termination'] or not row['termination']['original_process_group_still_present']
        if not row['within_budget'] or not row['no_children_remaining']:row.update(status='failed',failure='Inclusive allowance or group cleanup failed')
    return row


def original_group_state(group):
    members=[]
    for p in Path('/proc').iterdir():
        if not p.name.isdigit():continue
        try:
            text=(p/'stat').read_text();a=text[text.rfind(')')+2:].split()
            if int(a[2])==group:members.append({'pid':int(p.name),'state':a[0],'ppid':int(a[1])})
        except (FileNotFoundError,PermissionError,ProcessLookupError):continue
    return {'group':group,'members':members,'live_non_zombie_members':sum(x['state']!='Z' for x in members)}


def continuation_history_wall(previous):
    if any(row['status']=='pending' for row in previous):raise ValueError('Prior continuation pending')
    values=[row['wall_s'] for row in previous]
    if any(type(value) not in (int,float) or not math.isfinite(value) or value<0 for value in values):
        raise ValueError('Malformed prior wall budget')
    total=sum(values)
    if not math.isfinite(total):raise ValueError('Prior wall aggregate overflows')
    return total


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',type=Path,required=True);parser.add_argument('--execute',action='store_true')
    args=parser.parse_args();external=args.external.resolve();started=time.monotonic()
    parent=external/'resume-attempts';parent.mkdir(exist_ok=True);root=parent/str(uuid.uuid4());root.mkdir()
    result={'attempt':root.name,'scope':'Separate exact-cache original native build/loader/parser checks only; no public data',
            'status':'pending','processes':[],'no_children_remaining':True,'compiler_started':False,
            'build_process_started':False,'native_process_started':False,'public_data_opened':False,
            'native_qualified_positions':0,'original_stage_wall_s':858.8833693039778,'max_separate_stage_s':MAX_SECONDS}
    path=root/'receipt.json';durable_json(path,result);profile=None;cache=None;prior_wall=None
    try:
        if not args.execute:raise ValueError('Explicit separately reviewed parent compiler release absent')
        previous=[json.loads(p.read_text()) for p in parent.glob('*/receipt.json') if p!=path]
        prior_wall=continuation_history_wall(previous)
        if any(p.get('started') is True or (p.get('launch_intent') and p.get('started') is not False) for r in previous for p in r['processes']):
            raise ValueError('Prior continuation already launched; no repeated native attempt')
        deadline=started+MAX_SECONDS-prior_wall
        if time.monotonic()+POSTCHECK_RESERVE+PARSER_RESERVE>=deadline:raise ValueError('Separate cumulative allowance exhausted')
        profile=json.loads((HERE/'resume-freeze.json').read_text())
        result['resume_freeze_sha256']=native.sha(HERE/'resume-freeze.json')
        result['freeze_sha256']=profile['native_source_freeze_sha256']
        cache,source,preparation,partial,closure=verify_source_profile(HERE,external,profile,'before')
        result['original_group_current']=original_group_state(183918)
        if result['original_group_current']['live_non_zombie_members']:raise ValueError('Original native worker still live')
        libs=external/'native-prefix/usr/lib/x86_64-linux-gnu';env=os.environ.copy()
        env['LD_LIBRARY_PATH']=':'.join(map(str,[libs/'blas',libs/'lapack',libs]))+':/usr/lib/x86_64-linux-gnu'
        for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','BLAS_NUM_THREADS'):env[key]='1'
        def stage(name,command,allowance=None,compiling=False):
            record={'name':name,'command':command,'status':'pending','launch_intent':True,'started':None}
            result['processes'].append(record);result['no_children_remaining']=None;durable_json(path,result)
            def launched(evidence):
                record.update(evidence);result['no_children_remaining']=False
                result['native_process_started']=True
                if compiling:
                    result['build_process_started']=True
                    result['compiler_started']=None
                durable_json(path,result)
            limit=deadline-POSTCHECK_RESERVE-(PARSER_RESERVE if compiling else 0)
            if allowance is not None:limit=min(limit,time.monotonic()+allowance)
            evidence=run_process(command,root/(name+'.log'),limit,cache,env,launched)
            record.update(evidence);result['no_children_remaining']=record['no_children_remaining'];durable_json(path,result)
            if evidence['status']!='passed':raise ValueError('Native stage failed: '+name)
            return root/(name+'.log')
        plan_path=stage('dry-run',[str(native.NINJA),'-C',str(cache),'-n','-v','walkthu_calibration_driver'],10)
        expected=set(partial['remaining_compile_outputs'])|{'libov_msckf_lib.so','walkthu_calibration_driver'}
        plan=parse_plan(plan_path.read_text(),compilation_commands(cache),expected,cache)
        if plan!=profile['pending_commands']:raise ValueError('Reviewed pending command plan changed')
        stage('compile-link',[str(native.CMAKE),'--build',str(cache),'--target','walkthu_calibration_driver','--parallel','1'],compiling=True)
        binary=cache/'walkthu_calibration_driver';library=cache/'libov_msckf_lib.so'
        if not binary.is_file() or not library.is_file():raise ValueError('Native target outputs absent')
        abi=json.loads((HERE/'results/dependency-audit.json').read_text())
        approved={str(Path(x['path']).resolve()):x['sha256'] for x in abi['resolved_elf_closure'].values()}
        approved[str(library.resolve())]=native.sha(library)
        loader=stage('actual-loader',['/usr/bin/ldd',str(binary)],10)
        result['actual_loaded_runtime']=native.actual_loaded_libraries(loader.read_text(),approved)
        for i,seed in enumerate(preparation['seed_configs']):
            smoke=stage('smoke-'+str(i),[str(binary),'--smoke',str(Path(seed['directory'])/'estimator_config.yaml'),str(seed['focal_fraction']),'refine' if seed['refine'] else 'frozen'],6)
            text=smoke.read_text()
            if '"manager_and_initializer_guessed_K":true' not in text or '"no_sensors_opened":true' not in text:raise ValueError('Original no-sensor smoke assertion absent')
        if deadline-POSTCHECK_RESERVE-time.monotonic()<10:raise ValueError('Parser reject inclusive10s reservation unavailable')
        result['no_children_remaining']=None;result['parser_control_intent']=True;durable_json(path,result)
        controls=run_controls(binary,Path(preparation['seed_configs'][0]['directory'])/'estimator_config.yaml',root/'authored-native-controls',env)
        result['authored_native_controls']=controls
        result['no_children_remaining']=all(not x.get('termination',{}).get('original_process_group_still_present',False) for x in controls['cases'])
        durable_json(path,result)
        if controls['status']!='passed':raise ValueError('Eight actual native malformed rejects failed')
        deps=stage('post-deps',[str(native.NINJA),'-C',str(cache),'-t','deps'],10)
        prefix=json.loads(Path(json.loads((HERE/'results/prefix-files-freeze.json').read_text())['external_inventory']).read_text())
        result['actual_header_audit']=audit_post_dependencies(deps.read_text(),cache,source,external,closure,partial,prefix)
        result['actual_action_audit']=validate_final_ninja_log(cache,partial)
        result.update(status='passed',binary=str(binary),binary_sha256=native.sha(binary),library_sha256=native.sha(library),build_bytes=native.tree_bytes(cache))
    except Exception as error:result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if result['build_process_started'] and cache is not None:
            try:
                partial=json.loads((HERE/'results/native-timeout-partial-inventory.json').read_text())
                result['new_compilation_evidence']=new_compilation_evidence(cache,partial)
                if result['new_compilation_evidence']:result['compiler_started']=True
            except Exception as error:
                result['new_compilation_evidence_status']={'status':'unavailable','reason':str(error)}
        if profile is not None:
            try:
                # Failed partials retain their27original objects; only a complete
                # target can use the stricter exact36-output postcondition.
                verify_source_profile(HERE,external,profile,'after' if result['status']=='passed' else 'failed')
                result['frozen_inputs_postcheck']={'status':'passed'}
            except Exception as error:result.update(status='failed',frozen_inputs_postcheck={'status':'failed','failure':str(error)})
        else:result['frozen_inputs_postcheck']={'status':'unavailable','reason':'source-profile-not-loaded'}
        result['wall_s']=time.monotonic()-started;result['prior_separate_stage_wall_s']=prior_wall
        result['separate_aggregate_wall_s']=prior_wall+result['wall_s'] if prior_wall is not None else None
        result['within_budget']=result['separate_aggregate_wall_s']<=MAX_SECONDS if prior_wall is not None else None
        result['cumulative_original_and_resume_wall_s']=result['original_stage_wall_s']+result['separate_aggregate_wall_s'] if prior_wall is not None else None
        if result['within_budget'] is not True or result['no_children_remaining'] is not True:result['status']='failed'
        if result['status']=='passed' and result['compiler_started'] is not True:
            result.update(status='failed',failure='New completed compiler-action evidence unavailable')
        durable_json(path,result);print(json.dumps({'receipt':str(path),'status':result['status'],'sha256':native.sha(path)}))
    return 0 if result['status']=='passed' else 1

if __name__=='__main__':raise SystemExit(main())
