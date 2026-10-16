"""Bounded serial experiment execution; interrupted attempts remain blocked."""
import ctypes,datetime,hashlib,json,math,os,resource,shutil,signal,subprocess,time,uuid
from pathlib import Path
import importlib.util
_PROCESSES_PATH=Path(__file__).resolve().parent.parent/"basalt-vio-reactor/processes.py"
if hashlib.sha256(_PROCESSES_PATH.read_bytes()).hexdigest()!='95b8a60be41256d3206fa6893a059dd0da8a685ed9342579e76f46b906fe1aa4':
    raise ValueError('Approved descendant helper changed before import')
_spec=importlib.util.spec_from_file_location("verified_descendant_processes",_PROCESSES_PATH)
processes=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(processes)

FILE_CAP=128*1024*1024
TREE_CAP=1024*1024*1024
FREE_RESERVE=2*1024*1024*1024


def subreaper():
    # A detached grandchild can outlive/reparent away from a short-lived leader
    # between /proc samples. Linux adoption keeps it owned by this supervisor.
    libc=ctypes.CDLL(None,use_errno=True)
    if libc.prctl(36,1,0,0,0)!=0:raise OSError(ctypes.get_errno(),'Cannot enable required Linux child subreaper')
    value=ctypes.c_int()
    if libc.prctl(37,ctypes.byref(value),0,0,0)!=0 or value.value!=1:raise RuntimeError('Required subreaper not active')


def remember(child,owned,prior_children):
    processes.remember(child,owned)
    for pid,(parent,started,state)in processes.snapshot().items():
        if parent==os.getpid()and(pid,started)not in prior_children:owned.add((pid,started))
    processes.remember(child,owned)
    if len(owned)>512:raise ValueError('Owned descendant cap')


def cleanup(child,owned,prior_children):
    for sig in [signal.SIGTERM,signal.SIGKILL,signal.SIGKILL]:
        remember(child,owned,prior_children)
        for pid,started in processes.active(owned):
            try:os.kill(pid,sig)
            except ProcessLookupError:pass
        try:os.killpg(child.pid,sig)
        except ProcessLookupError:pass
        time.sleep(.05)
    child.wait(timeout=3)
    remember(child,owned,prior_children)
    # Reap adopted children after the direct Popen owner has retained its exit.
    for pid,started in owned:
        if pid==child.pid:continue
        try:os.waitpid(pid,os.WNOHANG)
        except ChildProcessError:pass
    return {'observed_owned_processes':len(owned),'active_owned_processes_after_cleanup':len(processes.active(owned)),'linux_subreaper_enabled':True}


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def inventory(root):
    total=count=0
    for directory,dirs,files in os.walk(root,followlinks=False):
        for name in [*dirs,*files]:
            path=Path(directory)/name
            if path.is_symlink():raise ValueError('Unexpected artifact symlink')
        for name in files:
            size=(Path(directory)/name).stat().st_size
            if size>=FILE_CAP:raise ValueError('Artifact file cap reached; possible truncated output')
            total+=size;count+=1
            if total>TREE_CAP or count>4096:raise ValueError('Artifact tree cap exceeded')
    return {'bytes':total,'files':count}


def capacity(root,extra=None):
    result=inventory(root);result['free_bytes']=shutil.disk_usage(root).free
    if extra is not None and not Path(extra).resolve().is_relative_to(Path(root).resolve()):
        added=inventory(extra);result['bytes']+=added['bytes'];result['files']+=added['files']
    if result['bytes']>TREE_CAP or result['files']>4096:raise ValueError('Combined artifact cap exceeded')
    if result['free_bytes']<FREE_RESERVE+FILE_CAP:raise ValueError('Disk reservation unavailable')
    return result


def active_group_members(group):
    count=0
    for path in Path('/proc').iterdir():
        if not path.name.isdigit():continue
        try:
            fields=(path/'stat').read_text().rsplit(')',1)[1].split()
            if int(fields[2])==group and fields[0]!='Z':count+=1
        except (FileNotFoundError,ProcessLookupError,PermissionError):pass
    return count


class Budget:
    active=None
    def __init__(self,path,seconds):
        if type(seconds)not in {int,float}or not math.isfinite(seconds)or seconds<=0:raise ValueError('Invalid fixed budget')
        self.path=Path(path);self.seconds=seconds;self.start=time.monotonic()
        self.id=uuid.uuid4().hex;self.lock=self.path.with_suffix(self.path.suffix+'.lock')
        self.closed=False
        self.path.parent.mkdir(parents=True,exist_ok=True)
        descriptor=os.open(self.lock,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        os.close(descriptor)
        try:
            if self.path.exists()and self.path.stat().st_size>8*1024*1024:raise ValueError('Oversized attempt ledger')
            self.ledger=json.loads(self.path.read_text())if self.path.exists()else{'budget_s':seconds,'attempts':[]}
            if type(self.ledger['budget_s'])not in {int,float}or self.ledger['budget_s']!=seconds:raise ValueError('Changed cumulative budget')
            if not isinstance(self.ledger['attempts'],list)or len(self.ledger['attempts'])>=128:raise ValueError('Invalid attempt list')
            if any(a.get('status')=='pending'for a in self.ledger['attempts']):raise ValueError('Interrupted pending attempt requires explicit no-child audit')
            if any(a.get('status')not in {'complete','failed'}or type(a.get('wall_s'))not in {int,float}or not math.isfinite(a['wall_s'])or a['wall_s']<0 for a in self.ledger['attempts']):raise ValueError('Invalid prior attempt cost')
            self.prior=sum(a['wall_s']for a in self.ledger['attempts'])
            if self.prior>=seconds:raise ValueError('Cumulative budget exhausted')
            self.attempt={'attempt_id':self.id,'status':'pending','wall_s':None,'parent_pid':os.getpid(),
                          'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),
                          'started_monotonic_s':self.start,'deadline_monotonic_s':self.start+seconds-self.prior,
                          'boot_id':Path('/proc/sys/kernel/random/boot_id').read_text().strip(),
                          'commands':[],'no_child_running':True}
            self.ledger['attempts'].append(self.attempt);self.save();Budget.active=self
        except BaseException:
            self.lock.unlink(missing_ok=True);raise

    def save(self):
        temporary=self.path.with_suffix(self.path.suffix+'.tmp')
        temporary.write_text(json.dumps(self.ledger,indent=2,allow_nan=False)+'\n');temporary.replace(self.path)

    def remaining(self):return self.seconds-self.prior-(time.monotonic()-self.start)

    def run(self,command,log,root,label,cap_s=None):
        remaining=self.remaining()
        if cap_s is not None:
            if type(cap_s)not in {int,float}or not math.isfinite(cap_s)or cap_s<=0:raise ValueError('Invalid declared per-command cap')
            remaining=min(remaining,cap_s)
        record={'command':[str(value)for value in command],'label':label,'exit_code':None,
                'actual_exit_code':None,'timed_out':False,'wall_s':0,'status':'not-executed'}
        self.attempt['commands'].append(record);self.save()
        if remaining<=0:raise RuntimeError('Cumulative execution budget exhausted')
        log=Path(log);record['artifacts_before']=capacity(root,log.parent)
        began=time.monotonic();process=None;failure=None;owned=set();prior_children=set();no_child=True
        record['declared_inclusive_command_cap_s']=cap_s
        def limits():
            resource.setrlimit(resource.RLIMIT_FSIZE,(FILE_CAP,FILE_CAP))
            resource.setrlimit(resource.RLIMIT_CORE,(0,0))
        try:
            subreaper()
            prior_children={(pid,started)for pid,(parent,started,state)in processes.snapshot().items()if parent==os.getpid()}
            with log.open('w')as output:
                self.attempt['no_child_running']=False;self.save()
                process=subprocess.Popen(record['command'],stdout=output,stderr=subprocess.STDOUT,
                                         start_new_session=True,preexec_fn=limits)
                no_child=None
                record.update(status='running',pid=process.pid,process_group=process.pid);self.save()
                remember(process,owned,prior_children)
                while process.poll()is None:
                    remember(process,owned,prior_children)
                    if time.monotonic()-began>=remaining:
                        record['timed_out']=True;break
                    capacity(root,log.parent)
                    time.sleep(min(.05,max(0,remaining-(time.monotonic()-began))))
        except BaseException as error:failure=error
        finally:
            if process is not None:
                try:
                    cleaned=cleanup(process,owned,prior_children)
                    remaining_members=active_group_members(process.pid)
                    no_child=remaining_members==0 and cleaned['active_owned_processes_after_cleanup']==0
                    record.update(process_group_final_kill_attempted=True,active_group_members_after_cleanup=remaining_members,cleanup=cleaned)
                    if not no_child:failure=failure or RuntimeError('Owned descendants remain after cleanup')
                except BaseException as error:
                    record['cleanup_failure']=str(error);failure=failure or error;no_child=None
                record.update(exit_code=process.returncode,actual_exit_code=process.returncode,owned_processes=sorted(list(owned)))
            if log.exists():record['log_sha256']=sha(log)
            try:record['artifacts_after']=capacity(root,log.parent)
            except BaseException as error:
                record['artifact_failure']=str(error);failure=failure or error
            wall=time.monotonic()-began
            record['within_inclusive_command_cap']=cap_s is None or wall<=cap_s
            if not record['within_inclusive_command_cap']:failure=failure or RuntimeError('Inclusive command cap exceeded')
            record.update(wall_s=wall,status='failed'if failure or record['timed_out']or record['exit_code']!=0 else'finished')
            self.attempt['no_child_running']=no_child;self.save()
        if failure:raise failure
        return record

    def close(self,status):
        if self.closed:return
        if self.attempt['no_child_running']is not True:raise RuntimeError('Cannot finalize unresolved cleanup proof')
        owned={tuple(item)for record in self.attempt['commands']for item in record.get('owned_processes',[])}
        if processes.active(owned)or any(active_group_members(record['process_group'])for record in self.attempt['commands']if 'process_group'in record):
            self.attempt['no_child_running']=False;self.save()
            raise RuntimeError('Cannot finalize budget while a child group remains active')
        self.attempt.update(status=status,wall_s=time.monotonic()-self.start,no_child_running=True)
        self.attempt['cumulative_wall_s']=self.prior+self.attempt['wall_s']
        self.attempt['within_budget']=self.attempt['cumulative_wall_s']<=self.seconds
        self.save();self.lock.unlink(missing_ok=True);self.closed=True


def save_previous(path):
    path=Path(path)
    if path.exists():
        history=path.parent/'attempt-history';history.mkdir(exist_ok=True)
        shutil.copyfile(path,history/(path.name+'.'+uuid.uuid4().hex))
