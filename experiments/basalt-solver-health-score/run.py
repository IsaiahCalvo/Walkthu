#!/usr/bin/env python3
"""MIT. One postseal diagnostic, no estimator/Worker/native execution."""
import time
START = time.monotonic()
import argparse
import hashlib
import importlib
import json
import os
from pathlib import Path
import sys
import unittest

HERE=Path(__file__).resolve().parent
FROZEN = None
FREEZE_SHA = None

def sha(path): return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def write(path,value):
    with Path(path).open('w') as stream:
        json.dump(value,stream,indent=2,allow_nan=False);stream.write('\n');stream.flush();os.fsync(stream.fileno())
def check():
    if time.monotonic()-START>=170:raise TimeoutError('170s execution deadline')
def guard():
    global FROZEN, FREEZE_SHA
    if FROZEN is None:
        FROZEN=json.loads((HERE/'freeze.json').read_text())['files'];FREEZE_SHA=sha(HERE/'freeze.json')
    if sha(HERE/'freeze.json')!=FREEZE_SHA:raise ValueError('freeze bytes drift')
    actual={name:sha(HERE/name) for name in FROZEN}
    if actual!=FROZEN:raise ValueError('frozen source drift')
    return actual

def pinned(path,digest,limit):
    check();p=Path(path)
    if p.is_symlink() or not p.is_file() or p.stat().st_size>limit:raise ValueError('bounded regular sealed input')
    if sha(p)!=digest:raise ValueError('sealed input hash mismatch')
    return p

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',required=True);args=parser.parse_args();out=Path(args.output)
    if not out.is_dir() or any(out.iterdir()):raise ValueError('fresh outer-created output directory')
    receipt={'schema':'walkthu-basalt-solver-health-result/v1','status':'pending','native_or_estimator_or_frontend_rerun':False,'raw_poses_are_eligible_provider_positions':False,'source_before':guard(),'execution_cap_s':170,'freeze_sha256':FREEZE_SHA}
    write(out/'receipt.json',receipt)
    try:
        controls=importlib.import_module('test_score');suite=unittest.defaultTestLoader.loadTestsFromModule(controls)
        with (out/'controls.log').open('w') as log:result=unittest.TextTestRunner(stream=log,verbosity=2).run(suite)
        receipt['controls']={'count':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),'passed':result.wasSuccessful()}
        if not result.wasSuccessful():raise ValueError('authored controls failed before data')
        check();score=importlib.import_module('score');plan=json.loads((HERE/'plan.json').read_text())
        handoff_path=pinned(plan['producer_handoff']['path'],plan['producer_handoff']['sha256'],65536);handoff=json.loads(handoff_path.read_text())
        root=Path(plan['producer_root']);producer_path=pinned(root/'receipt.json',plan['producer_receipt_sha256'],16*1024*1024);producer=json.loads(producer_path.read_text())
        terminal_path=pinned(root/'terminal-observation.json',plan['producer_terminal_sha256'],65536);terminal=json.loads(terminal_path.read_text())
        original_plan_path=pinned(plan['producer_plan_path'],plan['producer_plan_sha256'],4*1024*1024);original_plan=json.loads(original_plan_path.read_text())
        score.need(original_plan['runtime']['module']['sha256']==plan['artifact_sha256']==original_plan['lifecycleArtifact']['moduleSha256'] and original_plan['optimizer_actual_max_attempts']==16,'actual659/unchanged16-attempt method')
        score.need(handoff['status']=='terminal-sealed-operational-comparison' and handoff['receipt_sha256']==plan['producer_receipt_sha256'] and handoff['terminal_observation_sha256']==plan['producer_terminal_sha256'],'exact sealed completion binding')
        score.need(producer['status']=='completed-offline-comparison' and producer['passed'] is True and producer['source_unchanged'] is True and producer['final_source_unchanged'] is True and producer['remaining_owned']==[] and producer['plan_sha256']==plan['producer_plan_sha256'],'complete immutable producer')
        score.need(terminal['status']=='completed' and terminal['actual_exec_tool_exit_code']==0 and terminal['remaining_owned']==[] and terminal['public_queries']==1410 and terminal['public_cases_completed']==8 and terminal['source_unchanged'] is True and terminal['receipt_sha256']==plan['producer_receipt_sha256'],'actual producer exit/complete denominator/cleanup')
        source_inputs={'producer_handoff':{'path':str(handoff_path),'sha256':sha(handoff_path)},'producer_receipt':{'path':str(producer_path),'sha256':sha(producer_path)},'producer_terminal':{'path':str(terminal_path),'sha256':sha(terminal_path)},'producer_plan':{'path':str(original_plan_path),'sha256':sha(original_plan_path)}}
        parsed={};all_rows={}
        for name,rule in plan['profiles'].items():
            pins=handoff['profiles'][name]
            for key in ('raw.jsonl','summary.json','provided-calibration.json','provided-config.json'):
                pin=pins[key];p=pinned(pin['path'],pin['sha256'],64*1024*1024);score.need(p.stat().st_size==pin['bytes'],'exact sealed size')
                source_inputs[name+'/'+key]={'path':str(p),'sha256':pin['sha256'],'bytes':pin['bytes']}
            summary=json.loads(Path(pins['summary.json']['path']).read_text());score.need(summary['processed']==601 and summary['emitted']==601 and summary['firstCandidateIndex']==rule['anchor_index'],'all601 actual raw emitted/anchor')
            config=json.loads(Path(pins['provided-config.json']['path']).read_text());score.need(config['value0']['config.vio_max_iterations']==15,'actual inclusive16 attempt config')
            rows=score.load_rows(pins['raw.jsonl']['path'],check);parsed[name]=score.parse_rows(rows,name,rule,pins,check);all_rows[name]=rows
        # Reference access is only after all producer/raw/context admission passes.
        ref=pinned(plan['reference']['path'],plan['reference']['sha256'],8*1024*1024);truth=score.rigid.load_truth(ref);source_inputs['reference']={'path':str(ref),'sha256':plan['reference']['sha256'],'rows':len(truth)}
        aggregate={'schema':'walkthu-basalt-solver-health-aggregate/v1','scope':plan['scope'],'producer_status_preserved':producer['status'],'producer_exact_outer_wall_s':terminal.get('exact_independent_outer_wall_s'),'producer_timing_limit':terminal.get('timing_limit'),'profiles':{},'ground_truth_fed_to_provider':False,'provider_policy_modified':False,'heldout_or_blind':False,'raw_pose_coordinates_published':False,'same_world_recovery_qualification':None,'native_phone_accuracy':None,'480_phone_profile_exists':False}
        for name,rule in plan['profiles'].items():
            check();summary,details=score.assess(parsed[name],truth,rule['anchor_index']);aggregate['profiles'][name]=summary
            with (out/(name+'-per-query.jsonl')).open('w') as stream:
                for record in details:stream.write(json.dumps(record,allow_nan=False)+'\n')
        check();write(out/'aggregate.json',aggregate)
        after={name:sha(pin['path']) for name,pin in source_inputs.items()};score.need(all(after[name]==pin['sha256'] for name,pin in source_inputs.items()),'sealed input drift')
        receipt.update({'status':'completed-raw-solver-diagnostic-not-provider-recovery','inputs':source_inputs,'input_sha256_after':after,'aggregate_sha256':sha(out/'aggregate.json'),'source_after':guard(),'all601_per_profile_retained':True,'per_query_external':{name:{'sha256':sha(out/(name+'-per-query.jsonl')),'bytes':(out/(name+'-per-query.jsonl')).stat().st_size}for name in plan['profiles']}})
    except BaseException as error:
        receipt.update({'status':'failed','error_type':type(error).__name__,'reason':str(error)[:256]})
    receipt['persisted_wall_lower_bound_s']=time.monotonic()-START;write(out/'receipt.json',receipt)
    terminal={'status':receipt['status'],'receipt_sha256':sha(out/'receipt.json'),'post_write_wall_s':time.monotonic()-START}
    terminal['within_execution_cap']=terminal['post_write_wall_s']<170
    print(json.dumps(terminal),flush=True)
    return 0 if receipt['status']=='completed-raw-solver-diagnostic-not-provider-recovery' and terminal['within_execution_cap'] else 1

if __name__=='__main__':sys.exit(main())
