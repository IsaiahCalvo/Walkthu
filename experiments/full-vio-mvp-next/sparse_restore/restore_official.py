"""MIT. Executable exact-stream restore, DISABLED without a separate exact root grant.

Only NEW reviewed roots; no old SDK/AVD or customer input is opened. The grant
must admit the stage AND later guest/warm budgets conservatively. This module
never boots Android, enables a registry, or converts partial files into evidence.
"""
import argparse,hashlib,json,os,re,resource,time,urllib.parse,urllib.request
from pathlib import Path
from sparse_sdk import Restore,allocated
from stream_zip32 import extract

HERE=Path(__file__).resolve().parent

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def check_runtime_sources(plan):
    for item in plan['runtime_source_pins']:
        p=Path(item['path'])
        if str(p.resolve())!=item['realpath']or p.stat().st_size!=item['bytes']or sha(p)!=item['sha256']:raise ValueError('exact-restore-runtime-source-pin')

def joint_forecast(measured,written,cap,guest,warm,other):
    if any(type(x)is not int or x<0 for x in(measured,written,cap,guest,warm,other))or cap<=0 or guest!=4820930560 or warm<=0:
        raise ValueError('exact-guest-and-positive-new-warm-source-budget-required')
    projected=measured+max(0,cap-written)+guest+warm+other+64*1024**2+1024**3
    if projected>=15*1024**3:raise RuntimeError('fresh-joint-SDK-plus-future-plus-inside-floor')
    return projected

def main():
    q=argparse.ArgumentParser(description=__doc__);q.add_argument('--plan',required=True);q.add_argument('--plan-sha256',required=True);q.add_argument('--root-grant',required=True);q.add_argument('--root-grant-sha256',required=True);q.add_argument('--execute',action='store_true');a=q.parse_args()
    if not a.execute:raise RuntimeError('metadata-only-unless-explicit-execute-and-reviewed-grant')
    p=Path(a.plan);g=Path(a.root_grant)
    if p.resolve()!=p or g.resolve()!=g or sha(p)!=a.plan_sha256 or sha(g)!=a.root_grant_sha256:raise ValueError('exact-canonical-plan-and-root-grant')
    plan=json.loads(p.read_bytes());grant=json.loads(g.read_bytes());check_runtime_sources(plan)
    if grant.get('schema')!='walkthu-exact-sparse-SDK-root-grant/v1'or grant.get('root_authorized')is not True or grant.get('plan_sha256')!=a.plan_sha256 or grant.get('license_text_sha256')!=plan['license'][0]['license_text_sha256']:raise ValueError('exact-reviewed-free-source-and-license-grant')
    root=Path(grant['new_root']);cap=grant['SDK_allocated_cap_bytes'];guest=grant['later_guest_growth_bytes'];warm=grant['new_immutable_warm_source_budget_bytes'];other=grant['other_growth_bytes']
    if root.parent not in(Path('/tmp'),Path('/dev/shm'))or not re.fullmatch(r'walkthu-NEW-exact-sparse-SDK-[0-9a-f]{32}',root.name):raise ValueError('NEW-owned-prefix-only')
    if any(type(x)is not int or x<0 for x in(cap,guest,warm,other))or cap<=0:raise ValueError('explicit-integral-joint-stage-and-future-budgets')
    start=time.monotonic();deadline=start+600;policy=plan['resource_policy']
    events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
    if any(int(events[k])for k in('oom','oom_kill','oom_group_kill')):raise RuntimeError('preexisting-OOM-refuses')
    def guard(initial=False):
        if time.monotonic()>=deadline:raise TimeoutError('whole-stream-stage-cap')
        memory=dict((k,int(v))for k,v in(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines()));current=sum(memory[k]for k in('anon','shmem','kernel'))
        # Bytes already written into tmpfs are already in measured baseline.
        written=0 if not root.exists()else allocated(root)
        joint_forecast(current,written,cap,guest,warm,other)
        if resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024>64*1024**2:raise RuntimeError('actual-own-RSS-highwater64MiB-cap')
        latest=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        if any(latest[k]!=events[k]for k in('oom','oom_kill','oom_group_kill')):raise RuntimeError('actual-OOM-delta')
        for path,floor in[('/workspace',policy['workspace_floor_bytes']),('/tmp',max(policy['TMP_floor_bytes'],policy['original_guest_full_TMP_copy_floor_bytes']))]:
            v=os.statvfs(path)
            if v.f_bavail*v.f_frsize<floor:raise RuntimeError('filesystem-full-forensics-floor')
    guard(True)
    for x in plan['source_metadata_pins']:
        source=Path(x['path'])
        if source.stat().st_size!=x['bytes']or sha(source)!=x['sha256']:raise ValueError('source-metadata-pin')
    declared={key:{'bytes':v['bytes'],'sha256':v['sha256'],'sha1':v['publisher_SHA1']}for key,v in plan['packages'].items()}
    restore=Restore(root,plan['expected'],declared,cap,guard)
    try:
        for key,spec in plan['packages'].items():
            guard();url=urllib.parse.urlparse(spec['url'])
            if url.scheme!='https'or url.hostname!='dl.google.com'or url.query or url.fragment:raise ValueError('exact-official-HTTPS-source-only')
            with urllib.request.urlopen(spec['url'],timeout=min(10,max(1,deadline-time.monotonic())))as response:
                if response.status!=200 or response.geturl()!=spec['url']or response.headers.get('Content-Length')!=str(spec['bytes']):raise ValueError('exact-official-length-and-no-redirect')
                extract(response,restore,key,spec)
        result=restore.finalize();guard();check_runtime_sources(plan);result.update(elapsed_seconds=time.monotonic()-start,root=str(root),archive_bodies_retained=False,Android_or_JNI_executed=False)
    except BaseException as error:restore.fail(error);raise
    finally:
        try:check_runtime_sources(plan)
        except BaseException as error:restore.fail(error);raise
    print(json.dumps(result))

if __name__=='__main__':main()
