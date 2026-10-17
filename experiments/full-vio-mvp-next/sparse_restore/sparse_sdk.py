"""MIT. Quarantined sparse SDK writes; eligibility requires exact full closure.

No network, existing SDK or native runtime is opened here. A guard supplied by
an admitted caller must enforce clock, memory and both filesystem floors.
"""
import hashlib,json,os,stat
from pathlib import Path,PurePosixPath

CHUNK=65536

def relative(value):
    if type(value)is not str or not value or '\\'in value or '\0'in value or value.startswith('/'):
        raise ValueError('unsafe-relative-path')
    parts=(value[:-1]if value.endswith('/')else value).split('/')
    if any(p in ('','..','.')for p in parts):raise ValueError('unsafe-relative-path')
    return PurePosixPath(*parts)

def allocated(root):
    total=0
    for p in [root,*root.rglob('*')]:
        s=p.lstat()
        if not(stat.S_ISREG(s.st_mode)or stat.S_ISDIR(s.st_mode)):raise ValueError('symlink-or-special-in-owned-tree')
        total+=s.st_blocks*512
    return total

class Restore:
    def __init__(self,root,expected,packages,allocation_cap,guard=lambda:None):
        self.root=Path(root);self.guard=guard;self.guard()
        if not self.root.is_absolute()or self.root.resolve()!=self.root or self.root.exists()or self.root.is_symlink():raise ValueError('fresh-canonical-root-only')
        if type(allocation_cap)is not int or allocation_cap<=0:raise ValueError('bounded-allocation-cap')
        self.expected={str(relative(n)):dict(v)for n,v in expected.items()}
        if len(self.expected)!=len(expected):raise ValueError('duplicate-normalized-path')
        for v in self.expected.values():
            if type(v.get('bytes'))is not int or v['bytes']<0 or type(v.get('mode'))is not int or v['mode']not in(0o644,0o755,0o444,0o555)or len(v.get('sha256',''))!=64:raise ValueError('exact-logical-size-hash-rights-required')
        self.packages=packages;self.cap=allocation_cap;self.archives={};self.closed=set();self.active=None
        self.root.mkdir(mode=0o700);(self.root/'sdk').mkdir(mode=0o700)
        self.state={'schema':'walkthu-sparse-SDK-source-closure/v1','status':'in-progress','native_or_Android_qualified':False,'archives':{},'verified_files':0}
        self.save();self.check()
    def save(self):
        (self.root/'state.json').write_text(json.dumps(self.state,sort_keys=True)+'\n')
    def check(self,extra=0):
        self.guard()
        if allocated(self.root)+extra>self.cap:raise RuntimeError('owned-allocation-cap')
    def fail(self,error):
        self.state.update(status='failed-partial-ineligible',failure_class=type(error).__name__);self.save()
    def writer(self,name):
        name=str(relative(name))
        if self.state['status']!='in-progress':raise ValueError('failed-tree-never-reopened')
        if name not in self.expected or name in self.closed or self.active is not None:raise ValueError('foreign-duplicate-or-concurrent-member')
        target=self.root/'sdk'/name;parts=relative(name).parts
        directory=os.open(self.root/'sdk',os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
        try:
            for part in parts[:-1]:
                try:os.mkdir(part,mode=0o700,dir_fd=directory)
                except FileExistsError:pass
                child=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=directory);os.close(directory);directory=child
            self.check()
            fd=os.open(parts[-1],os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=directory)
        finally:os.close(directory)
        self.active=SparseWriter(self,name,target,self.expected[name],fd);return self.active
    def finish_archive(self,key,observed):
        if self.state['status']!='in-progress':raise ValueError('failed-tree-never-reopened')
        if key not in self.packages or key in self.archives or observed!=self.packages[key]:raise ValueError('exact-unique-complete-archive-required')
        self.archives[key]=observed;self.state['archives']=self.archives;self.save();self.check()
    def finalize(self):
        try:
            if self.state['status']!='in-progress':raise ValueError('failed-tree-never-reopened')
            if self.active is not None or self.closed!=set(self.expected)or self.archives!=self.packages:raise ValueError('partial-source-never-eligible')
            verify_tree(self.root,self.expected,self.guard)
            self.state.update(status='all-source-verified',verified_files=len(self.closed),allocated_bytes=allocated(self.root));self.save();self.check()
            return {'SDK_source_verified':True,'native_or_Android_qualified':False,'files':len(self.closed),'allocated_bytes':allocated(self.root)}
        except BaseException as error:self.fail(error);raise

class SparseWriter:
    def __init__(self,owner,name,path,expected,fd):
        self.owner,self.name,self.path,self.expected=owner,name,path,expected
        self.fd=fd;self.size=0;self.h=hashlib.sha256();self.done=False
    def write(self,data):
        if self.done or type(data)is not bytes or len(data)>CHUNK:raise ValueError('bounded-byte-block-only')
        if self.size+len(data)>self.expected['bytes']:raise ValueError('logical-size-overrun')
        self.owner.check();self.h.update(data)
        for offset in range(0,len(data),4096):
            block=data[offset:offset+4096]
            if any(block):
                self.owner.check(((len(block)+4095)//4096)*4096)
                view=memoryview(block)
                while view:
                    n=os.write(self.fd,view)
                    if n<=0:raise OSError('short-write')
                    view=view[n:]
            else:os.lseek(self.fd,len(block),os.SEEK_CUR)
        self.size+=len(data);self.owner.check()
    def close(self):
        if self.done:raise ValueError('already-closed-writer')
        try:
            if self.size!=self.expected['bytes']or self.h.hexdigest()!=self.expected['sha256']:raise ValueError('exact-logical-file-size-and-hash')
            os.ftruncate(self.fd,self.size);os.fchmod(self.fd,self.expected['mode']);os.fsync(self.fd)
        finally:os.close(self.fd);self.done=True
        self.owner.check();self.owner.closed.add(self.name);self.owner.active=None
    def abort(self):
        if not self.done:os.close(self.fd);self.done=True

def verify_tree(root,expected,guard=lambda:None):
    root=Path(root);base=root/'sdk';guard();actual=set()
    if root.is_symlink()or base.is_symlink()or not base.is_dir():raise ValueError('canonical-sdk-tree-required')
    for p in base.rglob('*'):
        guard();s=p.lstat()
        if stat.S_ISDIR(s.st_mode):continue
        if not stat.S_ISREG(s.st_mode):raise ValueError('symlink-or-special-closure')
        name=p.relative_to(base).as_posix();actual.add(name)
        if name not in expected:raise ValueError('foreign-closure-member')
        e=expected[name]
        if s.st_size!=e['bytes']or stat.S_IMODE(s.st_mode)!=e['mode']:raise ValueError('exact-closure-size-rights')
        h=hashlib.sha256()
        with os.fdopen(os.open(p,os.O_RDONLY|os.O_NOFOLLOW),'rb')as f:
            before=os.fstat(f.fileno())
            for block in iter(lambda:f.read(CHUNK),b''):guard();h.update(block)
            after=os.fstat(f.fileno())
        if (before.st_ino,before.st_size,before.st_mtime_ns)!=(after.st_ino,after.st_size,after.st_mtime_ns)or h.hexdigest()!=e['sha256']:raise ValueError('closure-source-change-or-hash')
    if actual!=set(expected):raise ValueError('incomplete-closure')
    return True

def eligible(root,expected,packages,guard=lambda:None):
    try:
        s=json.loads((Path(root)/'state.json').read_bytes())
        if s.get('status')!='all-source-verified'or s.get('archives')!=packages:return False
        return verify_tree(root,expected,guard)
    except(OSError,ValueError,RuntimeError):return False
