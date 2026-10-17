#!/usr/bin/env python3
"""MIT. Independently observe the actual bounded Level1 postprocessor terminal.

No guest or native code executes. Root invokes only AFTER genuine guest terminal,
using its exact observed SHA. The index is not trusted without this actual0
terminal, original source pins and empty owned group/process observations.
"""
import argparse
import json
import math
import os
from pathlib import Path
import resource
import signal
import subprocess
import time
import uuid
from level1_audit import need,parse,sha
from publish_level1 import raw_pin
from run_guest import PYTHON,APK_SHA,identity,absent_group,memory,free

HERE=Path(__file__).resolve().parent


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--caller-directory',required=True)
    parser.add_argument('--expected-guest-observation-sha256',required=True)
    parser.add_argument('--expected-plan-sha256',required=True)
    args=parser.parse_args(); started=time.monotonic()
    plan_sha=args.expected_plan_sha256
    need(type(plan_sha)is str and len(plan_sha)==64 and all(c in '0123456789abcdef'for c in plan_sha),'independently-pinned-reviewed-plan-SHA')
    caller=Path(args.caller_directory).absolute(); need(caller==caller.resolve() and caller.name.startswith('dual-guest-caller-'),'exact-observed-guest-caller')
    root_tool=caller/'tool-observation.json'
    observation=parse(raw_pin(root_tool,args.expected_guest_observation_sha256,1024**2))
    need(observation['plan_sha256']==plan_sha,'actual-root-observation-reviewed-plan-join')
    caller_receipt=Path(observation['caller_receipt_path']); need(caller_receipt==caller/'caller-receipt.json','same-actual-caller-receipt')
    actual_caller=parse(raw_pin(caller_receipt,observation['caller_receipt_sha256'],4*1024**2))
    plan_path=Path(actual_caller['argv'][-3]); need(actual_caller['argv'][-4]=='--plan' and actual_caller['argv'][-2]=='--expected-sha256' and actual_caller['argv'][-1]==plan_sha,'actual-caller-exact-plan-argv')
    plan=parse(raw_pin(plan_path,plan_sha,1024**2)); run_root=Path(actual_caller['run_root']); output=Path('/workspace/scratch/native-basalt-android-smoke-external')/('actual-Level1-publisher-'+uuid.uuid4().hex)
    raw_pin(PYTHON,plan['tools_sha256'][PYTHON],64*1024**2)
    baseline=memory(); need(baseline['baseline_bytes']+256*1024**2+128*1024**2<15*1024**3 and free('/workspace')>=128*1024**2 and free('/tmp')>=512*1024**2,'metadata-stage-fresh-memory-filesystem-guards')
    output.mkdir(mode=0o700)
    source_files=[HERE/'observe_publisher.py',HERE/'publish_level1.py',HERE/'level1_audit.py',HERE/'run_guest.py',HERE.parent/'dual_collector.py',HERE.parents[1]/'native_smoke.py']
    pins={str(path):sha(path.read_bytes()) for path in source_files}
    argv=[PYTHON,'-B',str(HERE/'publish_level1.py'),'--run-root',str(run_root),'--plan',str(plan_path),'--plan-sha256',plan_sha,
          '--root-tool',str(root_tool),'--root-tool-sha256',args.expected_guest_observation_sha256,
          '--outer',str(run_root/'outer.json'),'--outer-sha256',observation['outer_sha256'],
          '--receipt',str(run_root/'receipt.json'),'--receipt-sha256',observation['receipt_sha256'],
          '--apk',plan['apk']['path'],'--apk-sha256',APK_SHA,'--output',str(output/'publication')]
    result={'schema':'walkthu-native-v2-android-proof-publisher-tool/v1','status':'started','actual_tool_exit':None,
        'actual_whole_s':None,'declared_whole_s':120,'source_pre_post_held':False,'sources_sha256':pins,
        'final_owned':'unknown','remaining_groups':'unknown','actual_PID':os.getpid(),'argv':argv,
        'original_guest_tool_observation_sha256':args.expected_guest_observation_sha256,
        'publication_path':str(output/'publication/publication.json'),'publication_sha256':None,'raw_contents_in_receipt':False}
    def save(): (output/'publisher-tool.json').write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
    def limits():
        resource.setrlimit(resource.RLIMIT_AS,(256*1024**2,256*1024**2))
        resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        resource.setrlimit(resource.RLIMIT_FSIZE,(8*1024**2,8*1024**2))
    child=None; begin=None
    try:
        with (output/'publisher-output.log').open('wb') as log:
            begin=time.monotonic(); child=subprocess.Popen(argv,stdout=log,stderr=subprocess.STDOUT,start_new_session=True,preexec_fn=limits,env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1'))
            result['owned_child']=identity(child.pid); save()
            try: child.wait(timeout=120)
            except subprocess.TimeoutExpired:
                result['timeout_observed']=True; os.killpg(child.pid,signal.SIGKILL); child.wait(timeout=3)
            result.update(actual_tool_exit=child.returncode,actual_whole_s=time.monotonic()-begin)
        need(type(child.returncode) is int and child.returncode==0 and 0<result['actual_whole_s']<=120,'actual-observed-publisher-terminal0-within120')
        index=Path(result['publication_path']); raw=index.read_bytes(); observed=parse(raw,1024**2)
        need(observed['schema']=='walkthu-native-v2-android-proof-publication/v1' and observed['level']=='direct-jni-Level1' and observed['raw_contents_in_publication'] is False,'actual-produced-index')
        need(set(observed['files'])=={'proof.json','tool.json','owner.json','binding.json'},'actual-triplet-and-binding-index')
        for name,pin in observed['files'].items():
            path=Path(pin['path']); need(path==index.parent/name and path.resolve()==path and pin['realpath']==str(path),'actual-produced-file-location')
            body=raw_pin(path,pin['sha256'],2*1024**2); need(len(body)==pin['bytes'],'actual-produced-file-bytes')
        result['publication_sha256']=sha(raw); result['status']='passed-observed-publisher-terminal'
    except BaseException as error:
        result.update(status='failed-or-unknown',failure_class=type(error).__name__)
    finally:
        if child is not None:
            if child.poll() is None:
                os.killpg(child.pid,signal.SIGKILL); child.wait(timeout=3)
            if result['actual_tool_exit'] is None: result['actual_tool_exit']=child.returncode
            if result['actual_whole_s'] is None: result['actual_whole_s']=time.monotonic()-begin
            result['final_owned']=[] if identity(child.pid) is None else [identity(child.pid)]
            result['remaining_groups']=[] if absent_group(child.pid) is True else [child.pid]
        result['source_pre_post_held']=pins=={str(path):sha(path.read_bytes()) for path in source_files}
        if not result['source_pre_post_held'] or result['final_owned']!=[] or result['remaining_groups']!=[]: result['status']='failed-or-unknown'
        result['elapsed_s_lower_bound']=time.monotonic()-started; save()
        print(json.dumps({'status':result['status'],'actual_tool_exit':result['actual_tool_exit'],'actual_whole_s':result['actual_whole_s'],'publication_sha256':result['publication_sha256'],'publisher_tool_path':str(output/'publisher-tool.json'),'publisher_tool_sha256':sha((output/'publisher-tool.json').read_bytes()),'raw_contents_printed':False}))
    return 0 if result['status']=='passed-observed-publisher-terminal' else 1


if __name__=='__main__': raise SystemExit(main())
