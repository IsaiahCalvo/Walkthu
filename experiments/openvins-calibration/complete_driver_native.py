"""Separately reviewed driver-only build/check stage. No sensor replay path."""
import argparse
import json
import os
from pathlib import Path
import time
import uuid
import build_native as native
from controls import run_controls
from replay import durable_json
from resume_contract import compilation_commands,parse_plan
from resume_native import run_process,continuation_history_wall,original_group_state
from driver_completion_contract import (verify_profile,validate_cache,driver_compilation_evidence,audit_dependencies,
                                        DRIVER_OBJECT,DRIVER,LIBRARY)

HERE=Path(__file__).resolve().parent
MAX_SECONDS=240
POSTCHECK_RESERVE=60
PARSER_RESERVE=20
PRIOR_CHARGED_SECONDS=1388.4828875899839


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--external',type=Path,required=True);parser.add_argument('--execute',action='store_true')
    args=parser.parse_args();external=args.external.resolve();started=time.monotonic()
    parent=external/'driver-attempts';parent.mkdir(exist_ok=True);root=parent/str(uuid.uuid4());root.mkdir();path=root/'receipt.json'
    result={'attempt':root.name,'status':'pending','scope':'New exact driver-only native stage; no public data',
            'processes':[],'no_children_remaining':True,'compiler_started':False,'build_process_started':False,
            'native_process_started':False,'public_data_opened':False,'native_qualified_positions':0,
            'prior_charged_stage_wall_s':PRIOR_CHARGED_SECONDS,'max_separate_stage_s':MAX_SECONDS}
    durable_json(path,result);profile=None;cache=None;capture=None;closure=None;prior=None;deadline=None;env=os.environ.copy()
    def stage(name,command,allowance=None,compiling=False,postcheck=False):
        record={'name':name,'command':command,'status':'pending','launch_intent':True,'started':None}
        result['processes'].append(record);result['no_children_remaining']=None;durable_json(path,result)
        def launched(evidence):
            record.update(evidence);result['no_children_remaining']=False;result['native_process_started']=True
            if compiling:result.update(build_process_started=True,compiler_started=None)
            durable_json(path,result)
        limit=deadline if postcheck else deadline-POSTCHECK_RESERVE-(PARSER_RESERVE if compiling else 0)
        if allowance is not None:limit=min(limit,time.monotonic()+allowance)
        evidence=run_process(command,root/(name+'.log'),limit,cache,env,launched)
        record.update(evidence);result['no_children_remaining']=record['no_children_remaining'];durable_json(path,result)
        if evidence['status']!='passed':raise ValueError('Actual native stage failed: '+name)
        return root/(name+'.log')
    try:
        if not args.execute:raise ValueError('Explicit parent source-reviewed CPU release absent')
        previous=[json.loads(p.read_text()) for p in parent.glob('*/receipt.json') if p!=path]
        prior=continuation_history_wall(previous)
        if any(p.get('started') is True or (p.get('launch_intent') and p.get('started') is not False) for row in previous for p in row['processes']):
            raise ValueError('Driver stage already launched; no repeated native attempt')
        deadline=started+MAX_SECONDS-prior
        if time.monotonic()+POSTCHECK_RESERVE+PARSER_RESERVE>=deadline:raise ValueError('Separate cumulative240second allowance exhausted')
        profile=json.loads((HERE/'driver-completion-freeze.json').read_text())
        result['driver_freeze_sha256']=native.sha(HERE/'driver-completion-freeze.json')
        result['freeze_sha256']=profile['native_source_freeze_sha256']
        cache,source,preparation,capture,closure,summary=verify_profile(HERE,external,profile,'before')
        result['starting_cache_audit']=summary
        result['earlier_process_groups']=[original_group_state(group) for group in (183918,190771)]
        if any(row['live_non_zombie_members'] for row in result['earlier_process_groups']):raise ValueError('Earlier native worker still live')
        libs=external/'native-prefix/usr/lib/x86_64-linux-gnu';env=os.environ.copy()
        env['LD_LIBRARY_PATH']=':'.join(map(str,[libs/'blas',libs/'lapack',libs]))+':/usr/lib/x86_64-linux-gnu'
        for key in ('OMP_NUM_THREADS','OPENBLAS_NUM_THREADS','BLAS_NUM_THREADS'):env[key]='1'
        plan=stage('dry-run',[str(native.NINJA),'-C',str(cache),'-n','-v',DRIVER],10)
        commands=parse_plan(plan.read_text(),compilation_commands(cache),{DRIVER_OBJECT,DRIVER},cache)
        if commands!=capture['pending_commands']:raise ValueError('Exact two-command plan changed')
        stage('driver-compile-link',[str(native.CMAKE),'--build',str(cache),'--target',DRIVER,'--parallel','1'],compiling=True)
        validate_cache(cache,json.loads((HERE/'results/resume-actual-partial-artifacts.json').read_text()),capture,'after')
        binary=cache/DRIVER;library=cache/LIBRARY
        abi=json.loads((HERE/'results/dependency-audit.json').read_text())
        approved={str(Path(row['path']).resolve()):row['sha256'] for row in abi['resolved_elf_closure'].values()}
        approved[str(library.resolve())]=native.sha(library)
        loader=stage('actual-loader',['/usr/bin/ldd',str(binary)],10)
        result['actual_loaded_runtime']=native.actual_loaded_libraries(loader.read_text(),approved)
        for i,seed in enumerate(preparation['seed_configs']):
            log=stage('smoke-'+str(i),[str(binary),'--smoke',str(Path(seed['directory'])/'estimator_config.yaml'),str(seed['focal_fraction']),'refine' if seed['refine'] else 'frozen'],6)
            text=log.read_text()
            if '"manager_and_initializer_guessed_K":true' not in text or '"no_sensors_opened":true' not in text:raise ValueError('Original no-sensor parser assertion absent')
        if time.monotonic()+10>deadline-POSTCHECK_RESERVE:raise ValueError('Eight native reject10second reservation unavailable')
        result.update(no_children_remaining=None,parser_control_intent=True);durable_json(path,result)
        controls=run_controls(binary,Path(preparation['seed_configs'][0]['directory'])/'estimator_config.yaml',root/'authored-native-controls',env)
        result['authored_native_controls']=controls
        result['no_children_remaining']=all(not row.get('termination',{}).get('original_process_group_still_present',False) for row in controls['cases'])
        durable_json(path,result)
        if controls['status']!='passed':raise ValueError('Eight actual malformed rejects failed')
        result.update(status='passed',binary=str(binary),binary_sha256=native.sha(binary),library_sha256=native.sha(library))
    except Exception as error:result.update(status='failed',failure_type=type(error).__name__,failure=str(error))
    finally:
        if cache is not None and capture is not None:
            try:
                evidence=driver_compilation_evidence(cache,capture);result['driver_compilation_evidence']=evidence
                if evidence is not None:result['compiler_started']=True
            except Exception as error:result['driver_compilation_evidence_status']={'status':'unavailable','reason':str(error)}
        if profile is not None:
            try:
                cache,source,preparation,capture,closure,summary=verify_profile(HERE,external,profile,'after' if result['status']=='passed' else 'failed')
                result['frozen_inputs_postcheck']={'status':'passed','cache_audit':summary}
                if deadline is None or time.monotonic()+10>deadline:raise ValueError('Final dependency query reservation unavailable')
                log=stage('post-deps',[str(native.NINJA),'-C',str(cache),'-t','deps'],10,postcheck=True)
                source_pins=json.loads((HERE/'results/observer-preparation.json').read_text())['instrumented_source_hashes']
                prefix_record=json.loads((HERE/'results/prefix-files-freeze.json').read_text())
                prefix_pins=json.loads(Path(prefix_record['external_inventory']).read_text())['files']
                result['actual_dependency_audit']=audit_dependencies(log.read_text(),cache,closure,source,source_pins,external/'native-prefix',prefix_pins,result['status']=='passed')
            except Exception as error:result.update(status='failed',frozen_inputs_postcheck={'status':'failed','failure':str(error)})
        else:result['frozen_inputs_postcheck']={'status':'unavailable','reason':'source-profile-not-loaded'}
        cleanup=[row.get('no_children_remaining') for row in result['processes']]
        if result.get('parser_control_intent') and 'authored_native_controls' not in result:
            cleanup.append(None)
        if 'authored_native_controls' in result:
            for row in result['authored_native_controls']['cases']:
                present=row.get('termination',{}).get('original_process_group_still_present') if isinstance(row.get('termination'),dict) else None
                cleanup.append(not present if type(present) is bool else None)
        result['no_children_remaining']=False if False in cleanup else None if any(value is not True for value in cleanup) else True
        result['wall_s']=time.monotonic()-started;result['prior_separate_stage_wall_s']=prior
        result['separate_aggregate_wall_s']=prior+result['wall_s'] if prior is not None else None
        result['within_budget']=result['separate_aggregate_wall_s']<=MAX_SECONDS if prior is not None else None
        result['cumulative_all_native_stages_wall_s']=PRIOR_CHARGED_SECONDS+result['separate_aggregate_wall_s'] if prior is not None else None
        if result['within_budget'] is not True or result['no_children_remaining'] is not True:result['status']='failed'
        if result['status']=='passed' and result['compiler_started'] is not True:result.update(status='failed',failure='Actual new driver compile evidence absent')
        durable_json(path,result);print(json.dumps({'receipt':str(path),'status':result['status'],'sha256':native.sha(path)}))
    return 0 if result['status']=='passed' else 1

if __name__=='__main__':raise SystemExit(main())
