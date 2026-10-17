"""Reviewed v4 independent I/O owner around one isolated Next/browser attempt."""
import time
START=time.monotonic()
import argparse,hashlib,json,os,resource,sys,types
from pathlib import Path
from common import M,load_plan,output_size
H=Path(__file__).resolve().parent

def main():
    p=argparse.ArgumentParser();p.add_argument('--execute',action='store_true');p.add_argument('--plan',required=True);p.add_argument('--sha256',required=True)
    p.add_argument('--other-growth-bytes',type=int,required=True);p.add_argument('--reserve-basis',required=True)
    p.add_argument('--browser-transport-decision',required=True)
    a=p.parse_args()
    if not a.execute or a.other_growth_bytes<0 or not 1<=len(a.reserve_basis)<=512:raise ValueError('root lease and joint forecast required')
    if not 1<=len(a.browser_transport_decision)<=1024:raise ValueError('record actual Browser-versus-cloud-Playwright decision')
    plan=load_plan(a.plan,a.sha256)
    if hashlib.sha256(Path(__file__).read_bytes()).hexdigest()!=plan['entry_sha256']:raise ValueError('entry source drift')
    b=Path(plan['owner']['path']).read_bytes()
    if len(b)!=plan['owner']['bytes'] or hashlib.sha256(b).hexdigest()!=plan['owner']['sha256']:raise ValueError('same-byte v4 owner binding')
    owner=types.ModuleType('page_link_io_owner');owner.__file__=plan['owner']['path'];exec(compile(b,owner.__file__,'exec'),owner.__dict__)
    owner.PYTHON=plan['python']['path']
    needle='root.mkdir(exist_ok=True)'
    if owner.BOOTSTRAP.count(needle)!=1:raise ValueError('reviewed bootstrap anchor drift')
    owner.BOOTSTRAP=owner.BOOTSTRAP.replace(needle,'root.mkdir(parents=True,exist_ok=True)')
    def limits():
        os.sched_setaffinity(0,{plan['cpu']});resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(128*M,128*M))
        # V8/Chromium reserve large virtual address ranges. Physical aggregate
        # forecast/watch applies; no fictitious small AS quota for those children.
    def publisher_limits():
        limits();resource.setrlimit(resource.RLIMIT_AS,(512*M,512*M))
    owner.child_limits=limits;owner.publisher_limits=publisher_limits
    root=Path(plan['source_root']);external=Path(plan['external_root']);owner_output=external/'owner'
    if external.exists() or any(p.is_symlink() for p in external.parents):raise ValueError('fresh no-symlink external output required')
    def probe(_):
        s=dict(line.split() for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());e=dict(line.split() for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        def free(p):
            while not p.exists():p=p.parent
            t=os.statvfs(p);return t.f_bavail*t.f_frsize
        generated=output_size(root/'apps/web/.next');outputs=output_size(external,browser_ephemera=True)
        if generated>384*M or outputs>128*M:raise ValueError('384MiB Next / 128MiB external output cap')
        used=sum(int(s[k]) for k in ('anon','shmem','kernel'))
        return {'anon_shmem_kernel':used,'forecast':used+plan['own_growth_bytes']+a.other_growth_bytes,
            'other_growth_bytes':a.other_growth_bytes,'reserve_basis':a.reserve_basis,'tmp_free':free(Path('/tmp')),
            'source_free':free(root),'output_free':free(external),'protected_workspace_free':free(Path(plan['protected_main'])),'next_bytes':generated,'external_bytes':outputs,
            **{k:int(e.get(k,0)) for k in ('oom','oom_kill','oom_group_kill')}}
    def guard(s,baseline,admission=False,prebootstrap=False):
        required=(384+128+128+32)*M if admission else 128*M
        if s['forecast']>=15*1024**3 or s['protected_workspace_free']<128*M or s['tmp_free']<512*M or s['source_free']<required or s['output_free']<required:raise ValueError('fresh joint 15GiB/tmp512/workspace admission failed')
        if baseline is not None and any(s[k]!=baseline[k] for k in ('oom','oom_kill','oom_group_kill')):raise ValueError('actual OOM delta')
    owner.guard=guard
    pub=(H/'publish.py').read_bytes()
    if hashlib.sha256(pub).hexdigest()!=plan['publisher_sha256']:raise ValueError('publisher same-byte binding')
    publisher='PLAN_PATH='+repr(str(Path(a.plan).absolute()))+'\nPLAN_SHA='+repr(a.sha256)+'\n'+pub.decode()
    # Explicit allowlist avoids inherited customer/service credentials, preload
    # options and caches. Python owner paths remain authenticated in the plan.
    network_env={k:os.environ[k] for k in plan['inherited_public_network_variables'] if k in os.environ}
    env={**network_env,'PATH':str(Path(plan['node']['path']).parent)+':/usr/bin:/bin','LANG':'C.UTF-8','PYTHONDONTWRITEBYTECODE':'1',
         'PAGE_LINK_BROWSER_TRANSPORT_DECISION':a.browser_transport_decision}
    os.environ.clear();os.environ.update(env)
    argv=[plan['python']['path'],'-B',str(H/'worker.py'),'--plan',str(Path(a.plan).absolute()),'--sha256',a.sha256]
    result=owner.supervise(argv,owner_output,a.sha256,started=START,budgets=(360,30,20,10),probe=probe,publisher=publisher)
    os.set_blocking(sys.stdout.fileno(),False);body=(json.dumps(result,sort_keys=True)+'\n').encode()
    try:
        if len(body)>16384 or os.write(sys.stdout.fileno(),body)!=len(body):return 1
    except (BlockingIOError,BrokenPipeError):return 1
    return 0 if result['status']=='passed' and time.monotonic()-START<420 else 1
if __name__=='__main__':raise SystemExit(main())
