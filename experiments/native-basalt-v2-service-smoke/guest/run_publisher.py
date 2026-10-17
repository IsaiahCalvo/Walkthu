"""MIT. Actual child-free publisher caller/observer, never self-invents child exit0.

Future lease only:120whole/60publisher with bounded own group cleanup. Requires
independently pinned plan and source; no SDK/guest/native/compiler invocation.
"""
import time
START=time.monotonic()
import argparse,ctypes,hashlib,json,os,resource,signal,subprocess,sys
from pathlib import Path
M=1024**2
HERE=Path(__file__).resolve().parent


def sha(b):return hashlib.sha256(b).hexdigest()


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for name in ('plan','sha256','observer-sha256'):q.add_argument('--'+name,required=True)
    a=q.parse_args();raw=Path(a.plan).read_bytes();assert len(raw)<=2*M and sha(raw)==a.sha256
    assert sha(Path(__file__).read_bytes())==a.observer_sha256
    p=json.loads(raw);assert p['schema']=='walkthu-V2-Service-publication-plan/v1'
    out=Path(p['output']);assert not out.exists() and not any(x.is_symlink()for x in out.parents)
    os.sched_setaffinity(0,{3});resource.setrlimit(resource.RLIMIT_AS,(128*M,256*M));resource.setrlimit(resource.RLIMIT_FSIZE,(4*M,4*M));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    assert ctypes.CDLL(None).prctl(36,1,0,0,0)==0
    baseline=None;child=None;pg=None;samples=[];result={'schema':'walkthu-native-v2-android-proof-publisher-tool/v1','level':'production-Service-Level2','status':'failed-or-unknown','actual_tool_exit':None,'source_pre_post_held':False,'final_owned':'UNKNOWN','remaining_groups':'UNKNOWN','sources_sha256':{k:v['sha256']for k,v in p['source_pins'].items()},'observer_source_sha256':a.observer_sha256}
    def guard():
        nonlocal baseline
        assert time.monotonic()-START<120
        st=dict(x.split()for x in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines());ev=dict(x.split()for x in Path('/sys/fs/cgroup/memory.events').read_text().splitlines());oom={k:int(ev[k])for k in ('oom','oom_kill','oom_group_kill')}
        if baseline is None:baseline=oom
        assert not any(oom.values())and oom==baseline and sum(int(st[k])for k in ('anon','shmem','kernel'))+384*M<15*1024**3
        for path,floor in (('/tmp',512*M),('/workspace',128*M)):
            s=os.statvfs(path);assert s.f_bavail*s.f_frsize>=floor
        assert Path(a.plan).read_bytes()==raw and sha(Path(__file__).read_bytes())==a.observer_sha256
        for path,pin in p['source_pins'].items():
            b=Path(path).read_bytes();assert len(b)==pin['bytes']and sha(b)==pin['sha256']and str(Path(path).resolve())==pin['realpath']
        samples.append({'elapsed_s':time.monotonic()-START,'conservative_bytes':sum(int(st[k])for k in ('anon','shmem','kernel')),'oom':oom})
    def children():
        rows=[]
        for x in Path('/proc').glob('[0-9]*'):
            try:f=(x/'stat').read_text().rsplit(') ',1)[1].split()
            except (OSError,ValueError):continue
            if int(f[1])==os.getpid()or pg is not None and int(f[2])==pg:rows.append({'pid':int(x.name),'start_ticks':f[19],'state':f[0]})
        return rows
    def group_absent():
        if pg is None:return False
        try:os.killpg(pg,0);return False
        except ProcessLookupError:return True
    try:
        guard()
        argv=[sys.executable,'-B',str(HERE/'publish.py'),'--plan',str(Path(a.plan).absolute()),'--sha256',a.sha256]
        # Logs live in NEW sibling files and contain only the publisher's safe
        # terminal metadata/error class. Existing raw logs are never rewritten.
        log=out.parent/(out.name+'-publisher-stdout.txt');err=out.parent/(out.name+'-publisher-stderr.txt')
        at=time.monotonic()
        with log.open('xb')as stdout,err.open('xb')as stderr:
            child=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={k:v for k,v in os.environ.items()if k not in ('PYTHONPATH','PYTHONHOME','LD_PRELOAD','LD_LIBRARY_PATH')});pg=child.pid
            while True:
                try:result['actual_tool_exit']=child.wait(timeout=.5);break
                except subprocess.TimeoutExpired:
                    guard()
                    if time.monotonic()-at>=60:raise TimeoutError('actual-publisher60')
            result['actual_publisher_wall_s']=time.monotonic()-at
            assert result['actual_tool_exit']==0 and result['actual_publisher_wall_s']<60
        guard();assert not children()and group_absent()
        pubpath=out/'publication.json';b=pubpath.read_bytes();index=json.loads(b)
        assert index['schema']=='walkthu-native-v2-android-proof-publication/v1'and index['level']=='production-Service-Level2'and index['raw_contents_in_publication']is False
        assert set(index['files'])=={'proof.json','tool.json','owner.json','binding.json'}
        for name,pin in index['files'].items():
            f=out/name;v=f.read_bytes();assert not f.is_symlink()and str(f.resolve())==str(f)==pin['path']==pin['realpath']and len(v)==pin['bytes']and sha(v)==pin['sha256']
        result.update(publication_path=str(pubpath),publication_sha256=sha(b),source_pre_post_held=True)
    except BaseException as e:result.update(failure_class=type(e).__name__)
    finally:
        if child is not None and child.poll()is None:
            for sig in (signal.SIGTERM,signal.SIGKILL):
                try:os.killpg(pg,sig)
                except ProcessLookupError:pass
                try:child.wait(timeout=2)
                except subprocess.TimeoutExpired:pass
        if child is not None and result['actual_tool_exit']is None:result['actual_tool_exit']=child.poll()
        for row in children():
            try:os.kill(row['pid'],signal.SIGKILL)
            except ProcessLookupError:pass
        until=time.monotonic()+3
        while time.monotonic()<until:
            try:
                while os.waitpid(-1,os.WNOHANG)[0]>0:pass
            except ChildProcessError:pass
            if not children()and group_absent():break
            time.sleep(.05)
        result['final_owned']=children();result['remaining_groups']=[]if group_absent()else[pg]
        try:guard()
        except BaseException as e:result.update(final_guard_failure=type(e).__name__)
        if any(k in result for k in ('failure_class','final_guard_failure')):result['source_pre_post_held']=False
        result['actual_whole_s']=time.monotonic()-START;result['samples']=samples
        status=not any(k in result for k in ('failure_class','final_guard_failure'))and result['actual_tool_exit']==0 and not result['final_owned']and not result['remaining_groups']
        result['status']='passed-observed-publisher-terminal'if status else'failed-or-unknown'
        if out.exists():
            saved=out/'publisher-tool.json'
            with saved.open('x')as f:f.write(json.dumps(result,indent=2)+'\n');f.flush();os.fsync(f.fileno())
        else:status=False
    try:
        guard();os.set_blocking(1,False);body=(json.dumps({'status':'passed'if status else'failed','publisher_tool_path':str(out/'publisher-tool.json'),'actual_publisher_exit':result['actual_tool_exit'],'whole_s_lower_bound':time.monotonic()-START})+'\n').encode();assert len(body)<8192 and os.write(1,body)==len(body);guard()
    except BaseException as e:
        result.update(status='failed-or-unknown',source_pre_post_held=False,postwrite_failure_class=type(e).__name__)
        if out.exists():
            (out/'publisher-tool.json').write_text(json.dumps(result,indent=2)+'\n')
        return 1
    return 0 if status else 1


if __name__=='__main__':raise SystemExit(main())
