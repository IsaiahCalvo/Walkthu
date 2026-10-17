"""Authored source/refusal fixtures only. Never calls git worktree remove."""
import hashlib
import os
from pathlib import Path
import tempfile
import unittest
from guards import blob, normal_remove_argv, validate_approval


def oid(value):
    return hashlib.sha1(('blob '+str(len(value))+'\0').encode()+value).hexdigest()


class Guards(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(dir=os.environ['V19_TEST_FIXTURE_ROOT'])
        self.base=Path(self.tmp.name);self.file=self.base/'source.txt';self.file.write_bytes(b'authored-source-only')
        self.paths=tuple('/workspace/scratch/authored-'+str(n)for n in range(4))
        self.approval={'status':'root-approved-exact-four','selected_paths':list(self.paths),
            'executor_sha256':'executor','guards_sha256':'helper','proposal_sha256':'proposal',
            'current_input_scope_clear':True,'owner_dependency_clearances_complete':True,
            'no_retirement_of_unique_raw_or_artifact':True}

    def tearDown(self):self.tmp.cleanup()

    def test_exact_git_blob_body_passes(self):
        self.assertEqual(blob(self.file,oid(b'authored-source-only')),oid(b'authored-source-only'))
        self.assertEqual(self.file.read_bytes(),b'authored-source-only')

    def test_wrong_body_refused(self):
        with self.assertRaisesRegex(RuntimeError,'blob drift'):blob(self.file,oid(b'wrong'))

    def test_alias_refused(self):
        link=self.base/'alias';link.symlink_to(self.file)
        with self.assertRaisesRegex(RuntimeError,'regular source'):blob(link,oid(b'authored-source-only'))

    def test_hardlink_refused(self):
        os.link(self.file,self.base/'second')
        with self.assertRaisesRegex(RuntimeError,'regular source'):blob(self.file,oid(b'authored-source-only'))

    def test_changed_body_during_guard_refused(self):
        calls=0
        def mutate():
            nonlocal calls
            calls+=1
            if calls==2:self.file.write_bytes(b'changed-during-read')
        with self.assertRaisesRegex(RuntimeError,'blob drift'):blob(self.file,oid(b'authored-source-only'),mutate)

    def test_exact_approval_and_no_force_argv(self):
        validate_approval(self.approval,self.paths,'executor','helper','proposal')
        argv=normal_remove_argv('/authored-root',self.paths[0],self.paths)
        self.assertEqual(argv,['git','-C','/authored-root','worktree','remove','--',self.paths[0]])
        self.assertNotIn('--force',argv)

    def test_incomplete_or_stale_approval_refused(self):
        for key,value in [('status','UNAPPROVED'),('selected_paths',list(reversed(self.paths))),
            ('executor_sha256','changed'),('guards_sha256','changed'),('proposal_sha256','changed'),
            ('current_input_scope_clear',False),('owner_dependency_clearances_complete',False),
            ('no_retirement_of_unique_raw_or_artifact',False)]:
            with self.subTest(key=key),self.assertRaises(ValueError):
                validate_approval({**self.approval,key:value},self.paths,'executor','helper','proposal')

    def test_foreign_or_option_path_refused(self):
        for value in ['/workspace/scratch/foreign','--force',self.paths[0]+'/../other']:
            with self.subTest(value=value),self.assertRaises(ValueError):
                normal_remove_argv('/authored-root',value,self.paths)


if __name__=='__main__':
    import resource
    import signal
    resource.setrlimit(resource.RLIMIT_AS,(128*1024**2,128*1024**2))
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    os.sched_setaffinity(0,{1})
    signal.alarm(44)
    def guard():
        events=dict(line.split()for line in Path('/sys/fs/cgroup/memory.events').read_text().splitlines())
        if any(int(events[k])for k in ('oom','oom_kill','oom_group_kill')):raise RuntimeError('OOM baseline')
        memory=dict(line.split()for line in Path('/sys/fs/cgroup/memory.stat').read_text().splitlines())
        if sum(int(memory[k])for k in ('anon','shmem','kernel'))+2*1024**3+640*1024**2>=15*1024**3:raise RuntimeError('joint memory forecast')
        for path,floor in(('/workspace',128*1024**2),('/tmp',512*1024**2)):
            v=os.statvfs(path)
            if v.f_bavail*v.f_frsize<floor:raise RuntimeError('disk reserve')
    guard()
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Guards))
    guard()
    raise SystemExit(0 if result.wasSuccessful()else 1)
