# SPDX-License-Identifier: MIT
"""Child-free, streaming current GNU input snapshot; no tool/estimator execution."""
import time
START=time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource

MIB=1024**2
resource.setrlimit(resource.RLIMIT_AS,(256*MIB,256*MIB))
resource.setrlimit(resource.RLIMIT_CORE,(0,0))
resource.setrlimit(resource.RLIMIT_FSIZE,(8*MIB,8*MIB))


def current(path):
    p=Path(path);before=p.stat();h=hashlib.sha256();count=0
    if not p.is_file():raise ValueError('regular input only')
    with p.open('rb') as stream:
        while True:
            chunk=stream.read(MIB)
            if not chunk:break
            h.update(chunk);count+=len(chunk)
            if time.monotonic()-START>=55:raise TimeoutError('preparation-work55')
    after=p.stat()
    if (before.st_dev,before.st_ino,before.st_size,before.st_mtime_ns,before.st_ctime_ns)!=(after.st_dev,after.st_ino,after.st_size,after.st_mtime_ns,after.st_ctime_ns):
        raise ValueError('input changed while streaming')
    return {'bytes':count,'sha256':h.hexdigest(),'realpath':str(p.resolve())}


def memory():
    stat=dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
    events=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    return {'conservative_bytes':sum(int(stat[k]) for k in ['anon','shmem','kernel']),
            'memory_current_bytes':int(Path('/sys/fs/cgroup/memory.current').read_text()),
            'events':{k:int(v) for k,v in events.items()}}


def main():
    a=argparse.ArgumentParser();a.add_argument('--plan',type=Path,required=True);a.add_argument('--expected-plan-sha256',required=True)
    a.add_argument('--output',type=Path,required=True);a.add_argument('--other-growth-bytes',type=int,required=True);args=a.parse_args()
    if args.output.exists() or any(p.is_symlink() for p in args.output.parents):raise ValueError('fresh non-symlink output only')
    body=args.plan.read_bytes()
    if hashlib.sha256(body).hexdigest()!=args.expected_plan_sha256:raise ValueError('externally pinned source plan')
    plan=json.loads(body);baseline=memory()
    if args.other_growth_bytes<0 or baseline['conservative_bytes']+256*MIB+args.other_growth_bytes>=15*1024**3:
        raise ValueError('shared current+own+joint forecast hold')
    sources=dict(plan['metadata_inputs']);sources.update(plan['owned_source']);sources.update(plan['canonical_v2_source'])
    inputs=dict(sources);inputs.update(plan['reuse']['selected_core_header_pins']);inputs.update(plan['actual_old_link_inputs'])
    for row in plan['reuse']['cohort']:
        for key,pin in [('source',row['source_pin']),('object',row['object_pin'])]:inputs[row[key]]=pin
        inputs[row['actual_depfile']['depfile']]=row['actual_depfile']['depfile_identity']
    # Saved GNU driver/assembler/linker identities are frozen by the original
    # plan. Compiler-private helpers were absent from its published map; record
    # their new current identities explicitly, without pretending old attestation.
    full=json.loads(Path(next(k for k in plan['metadata_inputs'] if k.endswith('/full-build/plan.json'))).read_bytes())
    for path,pin in full['candidate_source_tool_platform_closure'].items():
        if path in ['/usr/bin/c++','/usr/bin/x86_64-linux-gnu-g++-14','/usr/bin/ld','/usr/bin/x86_64-linux-gnu-ld.bfd','/usr/bin/as','/usr/bin/x86_64-linux-gnu-as']:
            inputs[path]=pin
    supplementary=['/usr/libexec/gcc/x86_64-linux-gnu/14/cc1plus',
                   '/usr/libexec/gcc/x86_64-linux-gnu/14/collect2',
                   '/usr/libexec/gcc/x86_64-linux-gnu/14/lto-wrapper']
    observed={};samples=[{'phase':'before',**baseline}];minimum={}
    for root,reserve in [('/workspace',128*MIB),('/tmp',512*MIB)]:
        f=os.statvfs(root);free=f.f_bavail*f.f_frsize;minimum[root]=free
        if free<reserve+8*MIB:raise ValueError('fresh file reserve hold')
    for index,(path,pin) in enumerate(inputs.items()):
        actual=current(path)
        if actual!=pin:raise ValueError('current identity differs:'+path)
        observed[path]=actual
        if index%32==0:
            row=memory();samples.append({'phase':'current-inputs',**row})
            if row['conservative_bytes']+256*MIB+args.other_growth_bytes>=15*1024**3:raise ValueError('current shared forecast crossed')
            if any(row['events'].get(k,0)!=baseline['events'].get(k,0) for k in ['oom','oom_kill']):raise ValueError('OOM event delta')
    extra={path:current(path) for path in supplementary}
    final=memory();samples.append({'phase':'after',**final})
    if any(final['events'].get(k,0)!=baseline['events'].get(k,0) for k in ['oom','oom_kill']):raise ValueError('OOM event delta')
    if time.monotonic()-START>=55:raise TimeoutError('preparation-work55')
    result={'schema':'walkthu-gnu-front-witness-current-input-preparation/v1',
        'status':'PASSED-child-free-current-input-snapshot-NOT-build-admission','source_plan_sha256':args.expected_plan_sha256,
        'matched_saved_identities':observed,'matched_saved_count':len(observed),
        'supplementary_current_GNU_helpers_not_historically_pinned':extra,
        'stored_path_bytes_summed_with_aliases':sum(x['bytes'] for x in observed.values())+sum(x['bytes'] for x in extra.values()),
        'own_AS_bytes':256*MIB,'other_growth_bytes':args.other_growth_bytes,'resource_samples':samples,
        'resource_watch_kind':'bounded-checkpoint-samples-not-continuous-or-OS-reservation',
        'filesystem_free_before':minimum,'elapsed_s_lower_bound':time.monotonic()-START,
        'compiler_or_tools_executed':False,'test_or_estimator_execution':False,'case_pixels_vectors_or_reference_read':False,
        'current_inputs_must_be_checked_again_at_build':True,'children_spawned':0,'unmeasured_final_return_tail':True}
    args.output.write_text(json.dumps(result,indent=2)+'\n')
    elapsed=time.monotonic()-START
    print(json.dumps({'status':result['status'],'matched_saved_count':len(observed),'supplementary_GNU_helpers':len(extra),
        'receipt_sha256':current(args.output)['sha256'],'post_receipt_s_lower_bound':elapsed,'children_spawned':0}),flush=True)
    if time.monotonic()-START>=60:raise TimeoutError('preparation-whole60')


if __name__=='__main__':main()
