# SPDX-License-Identifier: MIT
"""Pinned GNU controls/build entry under the already qualified v4 I/O owner."""
import time
START=time.monotonic()
import argparse
import hashlib
import json
import os
from pathlib import Path
import resource
import subprocess
import sys
import types

HERE=Path(__file__).resolve().parent
OWNER=Path('/workspace/scratch/indoor-runtime/experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py')
OWNER_SHA='32f031f6c13aa05fae0b1ae6c2b9f53e9c1b1a8dc34a7f9a91bbbf5cf81107d8'
MIB=1024**2


def digest(path):
    h=hashlib.sha256()
    with Path(path).open('rb') as f:
        for b in iter(lambda:f.read(MIB),b''):h.update(b)
    return h.hexdigest()


def load(path,want):
    b=Path(path).read_bytes()
    if hashlib.sha256(b).hexdigest()!=want:raise ValueError('expected execution-plan bytes')
    v=json.loads(b)
    for p,pin in v['entry_source'].items():
        f=Path(p)
        if f.stat().st_size!=pin['bytes'] or str(f.resolve())!=pin['realpath'] or digest(f)!=pin['sha256']:
            raise ValueError('pre-import source drift:'+p)
    return v


def worker(args,plan):
    out=Path(plan['stages'][args.stage]['root']);receipt=out/'worker.json'
    r={'schema':'walkthu-gnu-front-witness-owned-worker/v1','status':'pending','stage':args.stage,
       'source_unchanged':False,'child_exit':1,'compiler_execution':'not-configured-authored-metadata-only',
       'estimator_executed':False}
    def save():receipt.write_text(json.dumps(r,indent=2)+'\n')
    save()
    try:
        if args.stage=='controls':
            log=out/'controls.log'
            with log.open('xb') as stream:
                child=subprocess.Popen([sys.executable,'-B','-m','unittest','discover','-s',str(HERE),'-p','test_reuse.py','-v'],
                    stdout=stream,stderr=subprocess.STDOUT,cwd=HERE)
                r['pid']=child.pid;save();code=child.wait()
            text=log.read_text()
            expected=plan['stages']['controls']['expected_tests']
            if code!=0 or '\nRan '+str(expected)+' tests in ' not in text or not text.rstrip().endswith('OK'):
                raise ValueError('all frozen authored metadata controls required')
            r.update(actual_tests=expected,actual_control_exit=code,log_sha256=digest(log),authored_metadata_only=True)
        else:
            # Authenticated above before this project import.
            from build_worker import build
            r['compiler_execution']='build-stage-invoked-outcome-unknown';save()
            try:r['build']=build(plan,out,args.plan,args.expected_plan_sha256)
            finally:
                try:
                    evidence=out/'build-evidence.json'
                    if evidence.exists():
                        actual=json.loads(evidence.read_bytes());commands=[v for v in actual['commands'] if v['name'].endswith(('-preflight','-compile')) or v['name']=='link']
                        r['actual_build_evidence_sha256']=digest(evidence)
                        r['recorded_compiler_commands']=commands
                        r['compiler_execution']='recorded-started-compiler-command' if commands else 'no-compiler-command-recorded-before-build-failure'
                except BaseException as e:r['build_evidence_reconciliation_error']=type(e).__name__
            if 'build_evidence_reconciliation_error' in r:raise ValueError('actual-build-evidence-reconciliation-failed')
        load(args.plan,args.expected_plan_sha256)
        r.update(status='passed',source_unchanged=True,child_exit=0)
    except BaseException as e:
        r.update(status='failed',error_type=type(e).__name__,error=str(e)[:400])
    save()
    print(json.dumps({'receipt':str(receipt),'sha256':digest(receipt)}),flush=True)
    return r['child_exit']


def main():
    p=argparse.ArgumentParser();p.add_argument('--execute',action='store_true');p.add_argument('--stage',choices=['controls','build'],required=True)
    p.add_argument('--plan',type=Path,required=True);p.add_argument('--expected-plan-sha256',required=True)
    p.add_argument('--other-growth-bytes',type=int,required=True);p.add_argument('--reserve-basis',required=True)
    p.add_argument('--worker',action='store_true');args=p.parse_args()
    if not args.execute or args.other_growth_bytes<0 or not 1<=len(args.reserve_basis)<=256:raise ValueError('exact stage and explicit joint resource forecast required')
    if not args.worker:
        hard=resource.getrlimit(resource.RLIMIT_AS)[1]
        hard=2*1024**3 if hard==resource.RLIM_INFINITY else min(hard,2*1024**3)
        resource.setrlimit(resource.RLIMIT_AS,(min(512*MIB,hard),hard))
    plan=load(args.plan,args.expected_plan_sha256);stage=plan['stages'][args.stage]
    if args.worker:return worker(args,plan)
    owner_bytes=OWNER.read_bytes()
    if hashlib.sha256(owner_bytes).hexdigest()!=OWNER_SHA or plan['owner_sha256']!=OWNER_SHA:raise ValueError('qualified outer-owner source drift')
    owner=types.ModuleType('exact_GNU_v4_owner');owner.__file__=str(OWNER)
    exec(compile(owner_bytes,str(OWNER),'exec'),owner.__dict__)
    # This parameterization is local to this invocation. The shared helper file
    # and all original magnetic/public/runtime plans remain byte unchanged.
    def limits():
        os.sched_setaffinity(0,{plan['cpu']})
        resource.setrlimit(resource.RLIMIT_AS,(stage['AS_bytes'],stage['AS_bytes']))
        resource.setrlimit(resource.RLIMIT_FSIZE,(128*MIB,128*MIB))
        resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    owner.child_limits=limits
    before='root.mkdir(exist_ok=True)'
    if owner.BOOTSTRAP.count(before)!=1:raise ValueError('qualified bootstrap anchor changed')
    # The new ignored external namespace may not exist yet. Its creation stays
    # inside the independently bounded bootstrap child, after ancestor checks.
    owner.BOOTSTRAP=owner.BOOTSTRAP.replace(before,'root.mkdir(parents=True,exist_ok=True)')
    out=Path(stage['root']);root=out/'owner'
    if out.exists() or any(p.is_symlink() for p in out.parents):raise ValueError('one fresh exact owned output required')
    removed=[]
    for k in ['PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH','CPATH','CPLUS_INCLUDE_PATH','C_INCLUDE_PATH','LIBRARY_PATH','COMPILER_PATH','GCC_EXEC_PREFIX','GCC_SPECS','NODE_OPTIONS','NODE_PATH','TMPDIR']:
        if k in os.environ:removed.append(k);del os.environ[k]
    os.environ.update(PATH='/usr/bin:/bin',LANG='C.UTF-8',LC_ALL='C.UTF-8',PYTHONDONTWRITEBYTECODE='1')
    def probe(path):
        stat=dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        events=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(path):
            s=os.statvfs(path);return s.f_bavail*s.f_frsize
        if out.exists():
            rows=[p for p in out.rglob('*') if p.is_file() or p.is_symlink()]
            if any(p.is_symlink() for p in rows) or any(p.stat().st_size>=128*MIB for p in rows) or sum(p.stat().st_size for p in rows)>=stage['output_cap_bytes']:
                raise ValueError('owned output/symlink cap')
        fsfree=free(out if out.exists() else out.parent if out.parent.exists() else '/workspace')
        if not out.exists() and fsfree<stage['output_cap_bytes']+160*MIB:raise ValueError('full output+128reserve+32margin admission')
        return {'forecast':sum(int(stat[k]) for k in ['anon','shmem','kernel'])+stage['forecast_bytes']+args.other_growth_bytes,
                'anon_shmem_kernel':sum(int(stat[k]) for k in ['anon','shmem','kernel']),
                'other_future_growth_bytes':args.other_growth_bytes,'reserve_basis':args.reserve_basis,
                'own_stage_forecast_bytes':stage['forecast_bytes'],'oom':int(events['oom']),'oom_kill':int(events['oom_kill']),
                'tmp_free':free('/tmp'),'source_free':free(HERE),'output_free':fsfree if out.exists() else None}
    argv=[sys.executable,'-B',str(HERE/'run.py'),'--execute','--stage',args.stage,'--plan',str(args.plan),
          '--expected-plan-sha256',args.expected_plan_sha256,'--other-growth-bytes',str(args.other_growth_bytes),
          '--reserve-basis',args.reserve_basis,'--worker']
    result=owner.supervise(argv,root,args.expected_plan_sha256,started=START,budgets=tuple(stage['budgets_s']),probe=probe)
    result.update(stage=args.stage,removed_ambient_variable_names=removed,other_growth_bytes=args.other_growth_bytes,
                  reserve_basis=args.reserve_basis,physical_qualification=None)
    os.set_blocking(sys.stdout.fileno(),False)
    body=(json.dumps(result,sort_keys=True)+'\n').encode()
    try:
        if len(body)>8192 or os.write(sys.stdout.fileno(),body)!=len(body):return 1
    except (BlockingIOError,BrokenPipeError):return 1
    return 0 if result['status']=='passed' and time.monotonic()-START<sum(stage['budgets_s']) else 1


if __name__=='__main__':raise SystemExit(main())
