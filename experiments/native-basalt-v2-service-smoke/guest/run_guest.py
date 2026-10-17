#!/usr/bin/env python3
"""MIT. Actual bounded caller/terminal observer for the reviewed NEW dual guest.

Importing this module never starts Android. Main requires the exact reviewed plan
SHA. Only NEW external metadata is written; no disk cleanup is automatic. Root
must separately grant an exclusive4.25GiB guest lease before invoking main.
"""
import argparse
import ctypes
import hashlib
import json
import math
import os
import re
from pathlib import Path
import signal
import subprocess
import time
import uuid
from journal_audit import need,obj as parse,sha

PLAN_SHA=None # no executable default; root binds actual inputs after build
DRAFT_SHA=None # no executable default; root binds actual inputs after build
APK_SHA=None # no executable default; root binds actual inputs after build
PYTHON='/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12'
HERE=Path(__file__).resolve().parent


def identity(pid):
    try:
        raw=Path('/proc',str(pid),'stat').read_text(); fields=raw[raw.rfind(')')+2:].split()
        return {'pid':pid,'start_ticks':fields[19],'process_group':int(fields[2])}
    except FileNotFoundError: return None


def absent_group(group):
    try: os.killpg(group,0)
    except ProcessLookupError: return True
    except PermissionError: return None
    return False


def children(pid):
    try: return [int(v) for v in Path('/proc',str(pid),'task',str(pid),'children').read_text().split()]
    except FileNotFoundError: return []


def absent_identity(old):
    now=identity(old['pid']); return now is None or now['start_ticks']!=old['start_ticks']


def memory():
    root=Path('/sys/fs/cgroup'); values=dict((k,int(v)) for k,v in (line.split() for line in (root/'memory.stat').read_text().splitlines()))
    return {'baseline_bytes':sum(values[k] for k in ('anon','shmem','kernel')),'events':dict((k,int(v)) for k,v in (line.split() for line in (root/'memory.events').read_text().splitlines()))}


def free(path):
    value=os.statvfs(path); return value.f_bavail*value.f_frsize


def bound_run_root(draft_raw,plan):
    need(sha(draft_raw)==DRAFT_SHA,'exact-bound-draft-root-metadata')
    draft=parse(draft_raw); need(draft['admission_plan_sha256']==PLAN_SHA and draft['admission_plan']==plan,'same-bound-plan-and-root')
    return Path(draft['new_run_output_root'])/plan['run_id']


def terminal_pass(result):
    wall=result.get('actual_whole_s')
    return (result.get('status')=='terminal-observed' and type(result.get('actual_tool_exit')) is int
            and result['actual_tool_exit']==0 and type(wall) in (int,float) and math.isfinite(wall) and 0<wall<=3990
            and result.get('all_observed_owned_groups_absent') is True
            and result.get('source_pre_post_held') is True and result.get('plan_pre_post_held') is True)


def observe_reaped_child(child,pid,status):
    if child is not None and pid==child.pid:
        child.returncode=os.waitstatus_to_exitcode(status)
        return child.returncode
    return None


def main():
    global PLAN_SHA,DRAFT_SHA,APK_SHA
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--plan',required=True); parser.add_argument('--expected-plan-sha256',required=True)
    parser.add_argument('--draft',required=True);parser.add_argument('--draft-sha256',required=True);parser.add_argument('--caller-sha256',required=True)
    args=parser.parse_args(); start=time.monotonic()
    need(sha(Path(__file__).read_bytes())==args.caller_sha256,'independently-pinned-caller')
    need(all(len(x)==64 and all(c in '0123456789abcdef'for c in x)for x in (args.expected_plan_sha256,args.draft_sha256)),'exact-root-digests')
    PLAN_SHA=args.expected_plan_sha256;DRAFT_SHA=args.draft_sha256
    p=Path(args.plan).absolute(); need(p==p.resolve(strict=True) and args.expected_plan_sha256==PLAN_SHA,'exact-reviewed-plan-only')
    raw=p.read_bytes(); need(sha(raw)==PLAN_SHA and len(raw)<=1024**2,'same-reviewed-plan-bytes'); plan=parse(raw)
    APK_SHA=plan['apk']['sha256']
    need(plan['interpreter']==PYTHON and len(APK_SHA)==64,'reviewed-interpreter-APK')
    need(plan['run_arguments'][-2:]==['--activity','org.walkthu.basalt.v2servicesmoke/expo.modules.walkthunativebasalt.ServiceV2Smoke'],'only-V2-Service-component')
    source=Path(plan['source_directory']); need(source==source.resolve(),'exact-generated-source')
    for name,expected in plan['source_files_sha256'].items(): need(sha((source/name).read_bytes())==expected,'current-generated-source-pin')
    before=memory(); need(before['baseline_bytes']+4563402752+268435456+134217728<15*1024**3,'fresh-exclusive-guest-shared-forecast')
    need(free('/workspace')>=1067028480 and free('/tmp')>=512*1024**2,'fresh-full-copy-growth-floor-and-tmp512')
    need(ctypes.CDLL(None,use_errno=True).prctl(36,1,0,0,0)==0,'actual-caller-subreaper')
    out=Path('/workspace/scratch/native-basalt-v2-service-smoke-external')/('guest-caller-'+uuid.uuid4().hex); out.mkdir(mode=0o700)
    run_root=bound_run_root(Path(args.draft).read_bytes(),plan)
    need(run_root==run_root.resolve()and str(run_root.parent).startswith('/workspace/scratch/native-basalt-android-smoke-guest-'),'exact-new-workspace-root')
    command=['/usr/bin/timeout','--signal=TERM','--kill-after=20s','3990s','/usr/bin/taskset','-c','0',PYTHON,'-B',str(source/'verify_plan.py'),'--plan',str(p),'--expected-sha256',PLAN_SHA]
    caller_sources={name:sha((HERE/name).read_bytes()) for name in ('run_guest.py','journal_audit.py')}
    result={'schema':'walkthu-V2-Service-guest-caller/v1','status':'started','plan_sha256':PLAN_SHA,'apk_sha256':APK_SHA,'declared_whole_s':3990,'TERM_s':3990,'KILL_grace_s':20,'PID':os.getpid(),'argv':command,'source_sha256':caller_sources,'initial_memory':before,'initial_workspace_free':free('/workspace'),'initial_tmp_free':free('/tmp'),'raw_journals_or_logcat_in_receipt':False,'run_root':str(run_root),'output_root':str(out),'owned_observed':[]}
    def save(): (out/'caller-receipt.json').write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
    observed={}; child=None; launch=None
    def discover():
        todo=children(os.getpid()); visited=set()
        while todo:
            pid=todo.pop()
            if pid in visited: continue
            visited.add(pid); current=identity(pid)
            if current: observed[(pid,current['start_ticks'])]=current
            todo.extend(children(pid))
        result['owned_observed']=list(observed.values())
    def stop_owned():
        # Signal only currently owned descendants with unchanged process epochs.
        discover()
        for sig in (signal.SIGTERM,signal.SIGKILL):
            for old in list(observed.values()):
                if not absent_identity(old):
                    try: os.kill(old['pid'],sig)
                    except ProcessLookupError: pass
            end=time.monotonic()+3
            while time.monotonic()<end:
                try: pid,status=os.waitpid(-1,os.WNOHANG)
                except ChildProcessError: break
                if pid:
                    observed_exit=observe_reaped_child(child,pid,status)
                    if observed_exit is not None: result.setdefault('caller_child_waitpid_observations',[]).append({'pid':pid,'raw_wait_status':status,'exit':observed_exit})
                else: time.sleep(.05)
    def interrupted(*_): raise RuntimeError('caller-interrupted-preserve-new-disks')
    for sig in (signal.SIGTERM,signal.SIGINT): signal.signal(sig,interrupted)
    try:
        with (out/'caller-output.log').open('wb') as log:
            # Bash builtin time gives actual time-p alongside monotonic caller wall.
            env=dict(os.environ,PYTHONDONTWRITEBYTECODE='1')
            launch=time.monotonic(); child=subprocess.Popen(['/bin/bash','-c','time -p "$@"','walkthu-V2-Service-guest',*command],stdout=log,stderr=subprocess.STDOUT,start_new_session=True,env=env)
            result['caller_child']=identity(child.pid); save()
            while child.poll() is None:
                discover(); current=memory(); result['latest_memory']=current; result['elapsed_s_lower_bound']=time.monotonic()-launch; save()
                need(time.monotonic()-launch<4015,'declared-whole-plus-kill-caller-observation-bound')
                need(current['baseline_bytes']<15*1024**3 and all(current['events'].get(k,0)==before['events'].get(k,0) for k in ('oom','oom_kill','oom_group_kill')),'caller-memory-OOM-stop')
                need((out/'caller-output.log').stat().st_size<=8*1024**2,'caller-output-cap')
                time.sleep(.5)
            result['actual_tool_exit']=child.returncode; result['actual_whole_s']=time.monotonic()-launch
        timing=re.search(rb'(?m)^real ([0-9]+(?:\.[0-9]+)?)\nuser ([0-9]+(?:\.[0-9]+)?)\nsys ([0-9]+(?:\.[0-9]+)?)\s*$',(out/'caller-output.log').read_bytes())
        result['Bash_time_p']={k:float(v) for k,v in zip(('real_s','user_s','sys_s'),timing.groups())} if timing else None
        discover(); stop_owned()
        result['status']='terminal-observed'
    except BaseException as error:
        result.update(status='failed-or-unknown',failure_class=type(error).__name__)
        stop_owned()
        if child is not None:
            try: child.wait(timeout=3)
            except subprocess.TimeoutExpired: pass
            result['actual_tool_exit']=child.returncode
        result['actual_whole_s']=time.monotonic()-launch if launch else None
    finally:
        # Read only source-produced process identities; no raw journal/pose output.
        try:
            outer_path=run_root/'outer.json'; receipt_path=run_root/'receipt.json'
            outer_raw=outer_path.read_bytes(); receipt_raw=receipt_path.read_bytes(); outer=parse(outer_raw); receipt=parse(receipt_raw)
            for old in [outer['outer_runtime_process'],outer['inner_runtime_process_group']]: observed[(old['pid'],old['start_ticks'])]=old
            groups={old['process_group'] for old in observed.values() if old.get('process_group') and old['process_group']!=os.getpgrp()}
            groups.update(x['pid'] for x in receipt['cleanup']['leaders'])
            remaining=[group for group in sorted(groups) if absent_group(group) is not True]
            owned=[old for old in observed.values() if not absent_identity(old)]
            result.update(final_owned=owned,remaining_groups=remaining,all_observed_owned_groups_absent=not remaining and not owned,outer_sha256=sha(outer_raw),receipt_sha256=sha(receipt_raw),actual_guest_inner_exit=outer.get('exit'))
        except BaseException as error:
            result.update(final_owned='unknown',remaining_groups='unknown',all_observed_owned_groups_absent=False,terminal_metadata_failure_class=type(error).__name__)
        result['source_pre_post_held']=caller_sources=={name:sha((HERE/name).read_bytes()) for name in caller_sources}
        result['plan_pre_post_held']=sha(p.read_bytes())==PLAN_SHA
        result['elapsed_s']=time.monotonic()-start; save()
        observation={key:result.get(key) for key in ('actual_tool_exit','actual_whole_s','declared_whole_s','final_owned','remaining_groups','all_observed_owned_groups_absent','outer_sha256','receipt_sha256','plan_sha256','apk_sha256','source_pre_post_held','plan_pre_post_held')}
        observation.update(schema='walkthu-V2-Service-guest-tool/v1',actual_inner_exit=result.get('actual_guest_inner_exit'),caller_status=result['status'],caller_terminal_conditions_passed=terminal_pass(result),caller_receipt_sha256=sha((out/'caller-receipt.json').read_bytes()),caller_receipt_path=str(out/'caller-receipt.json'),caller_sources_sha256=caller_sources,observed_ledger_scope='observed descendants plus all original source-produced leaders; not continuous all-descendant RSS enforcement')
        (out/'tool-observation.json').write_text(json.dumps(observation,sort_keys=True,indent=2)+'\n')
        print(json.dumps({'status':result['status'],'actual_tool_exit':result.get('actual_tool_exit'),'actual_whole_s':result.get('actual_whole_s'),'tool_observation_path':str(out/'tool-observation.json'),'tool_observation_sha256':sha((out/'tool-observation.json').read_bytes()),'run_root':str(run_root),'raw_contents_printed':False}),flush=True)
    return 0 if terminal_pass(result) else 1


if __name__=='__main__': raise SystemExit(main())
