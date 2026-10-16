"""MIT. Serial compiler ownership using the root gate's Linux adoption/reap pattern."""
import ctypes
import hashlib
import json
import os
from pathlib import Path
import resource
import shutil
import signal
import subprocess
import time


class Interrupted(RuntimeError): pass


class Runner:
    def __init__(self,output,started,seconds,receipt):
        self.output=Path(output);self.started=started;self.seconds=seconds;self.receipt=receipt
        self.cleaning=False;self.signals=[]
        libc=ctypes.CDLL(None,use_errno=True)
        if libc.prctl(36,1,0,0,0)!=0:raise RuntimeError('Linux child subreaper unavailable')
        enabled=ctypes.c_int()
        if libc.prctl(37,ctypes.byref(enabled),0,0,0)!=0 or enabled.value!=1:raise RuntimeError('Subreaper not active')
        for value in (signal.SIGINT,signal.SIGTERM):signal.signal(value,self.interrupt)

    def interrupt(self,number,_frame):
        self.signals.append(number)
        if not self.cleaning:raise Interrupted('Owned build interrupted')

    @staticmethod
    def members(group):
        found=[]
        for entry in Path('/proc').iterdir():
            if not entry.name.isdecimal():continue
            try:
                f=(entry/'stat').read_text().rsplit(') ',1)[1].split()
                if int(f[2])==group or int(f[1])==os.getpid():
                    found.append({'pid':int(entry.name),'state':f[0],'ppid':int(f[1]),'pgid':int(f[2]),'start_ticks':int(f[19])})
            except (FileNotFoundError,ProcessLookupError):pass
        return found

    @staticmethod
    def signal_member(member,sig):
        try:
            f=Path('/proc',str(member['pid']),'stat').read_text().rsplit(') ',1)[1].split()
            if int(f[19])==member['start_ticks']:os.kill(member['pid'],sig)
        except (FileNotFoundError,ProcessLookupError):pass

    @staticmethod
    def reap():
        try:
            while os.waitpid(-1,os.WNOHANG)[0]:pass
        except ChildProcessError:pass

    def capacity(self):
        total=count=0
        for directory,dirs,files in os.walk(self.output,followlinks=False):
            for name in [*dirs,*files]:
                p=Path(directory)/name
                if p.is_symlink():raise RuntimeError('Unexpected artifact symlink')
            for name in files:
                p=Path(directory)/name;size=p.stat().st_size
                if size>=128*1024*1024:raise RuntimeError('Artifact file saturation')
                total+=size;count+=1
        if total>1024*1024*1024 or count>1024:raise RuntimeError('Build artifact cap')
        if shutil.disk_usage(self.output).free<256*1024*1024:raise RuntimeError('Build disk reserve')
        return {'bytes':total,'files':count}

    def remaining(self):return self.seconds-(time.monotonic()-self.started)

    def run(self,command,name,cap):
        start=time.monotonic();allowance=min(cap,self.remaining()-60)
        if allowance<=0:raise RuntimeError('No reserved build time before spawn')
        record={'name':name,'command':list(map(str,command)),'status':'pending','declared_inclusive_cap_s':allowance,
                'actual_exit_code':None,'timed_out':False,'cleanup_complete':None}
        self.receipt['commands'].append(record);self.save()
        process=None;error=None;log=self.output/(name+'.log')
        def limits():
            resource.setrlimit(resource.RLIMIT_CORE,(0,0))
            resource.setrlimit(resource.RLIMIT_FSIZE,(128*1024*1024,128*1024*1024))
        try:
            self.capacity()
            with log.open('xb') as stream:
                process=subprocess.Popen(record['command'],stdout=stream,stderr=subprocess.STDOUT,
                    cwd=self.output,start_new_session=True,preexec_fn=limits,
                    env=dict(os.environ,OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1'))
                record.update(pid=process.pid,process_group=process.pid,status='running');self.save()
                while process.poll() is None:
                    if time.monotonic()-start>=allowance-5:record['timed_out']=True;break
                    self.capacity();time.sleep(.05)
        except BaseException as caught:error=caught
        finally:
            self.cleaning=True
            try:
                if process is not None:
                    record['original_members_before_cleanup']=self.members(process.pid)
                    for sig in (signal.SIGTERM,signal.SIGKILL):
                        for member in self.members(process.pid):self.signal_member(member,sig)
                        try:os.killpg(process.pid,sig)
                        except ProcessLookupError:pass
                        if sig==signal.SIGTERM:time.sleep(.05)
                    process.wait(timeout=2)
                    deadline=time.monotonic()+5
                    while True:
                        self.reap();final=self.members(process.pid)
                        if not final or time.monotonic()>=deadline:break
                        for member in final:self.signal_member(member,signal.SIGKILL)
                        time.sleep(.02)
                    record.update(actual_exit_code=process.returncode,remaining_after_cleanup=final,cleanup_complete=not final)
                else:record['cleanup_complete']=True
                if log.exists():record['log_sha256']=hashlib.sha256(log.read_bytes()).hexdigest()
                record['artifacts_after']=self.capacity()
            except BaseException as caught:
                error=error or caught;record['cleanup_error']=repr(caught)
                # A post-cleanup artifact/log check cannot erase the actual
                # already-observed group absence. A cleanup exception that
                # precedes that observation still remains unknown.
                if 'remaining_after_cleanup' not in record:record['cleanup_complete']=None
            finally:self.cleaning=False
            record['wall_s']=time.monotonic()-start
            record['status']='passed' if not error and record['actual_exit_code']==0 and not record['timed_out'] and record['cleanup_complete'] is True and record['wall_s']<=allowance else 'failed'
            if error:record['error']=repr(error)
            self.save()
        if record['status']!='passed':raise RuntimeError('Fresh build step failed: '+name)
        return record

    def save(self):
        self.receipt['wall_s_lower_bound']=time.monotonic()-self.started
        temporary=self.output/'receipt.tmp';temporary.write_text(json.dumps(self.receipt,indent=2)+'\n')
        temporary.replace(self.output/'receipt.json')
