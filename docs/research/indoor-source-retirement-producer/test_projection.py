"""Six authored isolated fixtures; never target live candidate paths."""
import hashlib, json, os, stat, subprocess, tempfile, unittest
from pathlib import Path
import projection as p

class Controls(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='exact-projection-', dir=os.environ['TMPDIR'])
        self.base = Path(self.tmp.name); self.root = self.base/'source'; self.root.mkdir(); self.copy = self.base/'independent'; self.copy.mkdir()
        self.file = self.root/'app.ts'; self.file.write_text('export const answer = 42;\n'); (self.copy/'app.ts').write_bytes(self.file.read_bytes())
        self.git('init', '--template=', '-q'); self.git('add', 'app.ts'); self.git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@invalid', 'commit', '-qm', 'source')
        self.manifest = p.qualify(self.root, self.copy, ['app.ts'], {'current_and_prospective':'CLEAR','live_action_authorized':False})
        self.manifest['retirement_authorized'] = True
    def tearDown(self): self.tmp.cleanup()
    def git(self, *args): return p.git(self.root, *args)
    def run_projection(self, manifest=None, hook=lambda *_:None, guard=lambda:None):
        m = manifest or self.manifest; sha = p.digest(json.dumps(m,sort_keys=True,separators=(',',':')).encode())
        return p.project(m, sha, self.base/'stage', 1, guard, hook)
    def test_exact_restore_preserves_index_ref_adjacent_ignored_and_alias(self):
        exclude=self.root/'.git/info/exclude';exclude.parent.mkdir(exist_ok=True);exclude.write_text('node_modules/\ndeps\n')
        ignored = self.root/'node_modules'; ignored.mkdir(); sentinel=ignored/'sentinel.bin'; sentinel.write_bytes(b'protected\x00bytes')
        target = self.base/'external'; target.mkdir(); other=target/'keep';other.write_bytes(b'outside');alias=self.root/'deps';alias.symlink_to(target, target_is_directory=True)
        before = {str(x):p.stamp(x.lstat()) for x in (ignored,sentinel,target,other,alias,exclude)}; state=p.git_state(self.root); content=self.file.read_bytes()
        result=self.run_projection();self.assertEqual(result['status'],'projected');self.assertFalse(self.file.exists());self.assertEqual(p.git_state(self.root),state)
        r=p.rollback(self.manifest,result['removed'],self.base/'stage');self.assertTrue(r['bytes_mode_mtime_exact']);self.assertEqual(self.file.read_bytes(),content)
        self.assertEqual(stat.S_IMODE(self.file.stat().st_mode),stat.S_IMODE(self.manifest['files'][0]['metadata']['mode']))
        self.assertEqual(self.file.stat().st_mtime_ns,self.manifest['files'][0]['metadata']['mtime_ns'])
        self.assertEqual({str(x):p.stamp(x.lstat()) for x in (ignored,sentinel,target,other,alias,exclude)},before);self.assertEqual(sentinel.read_bytes(),b'protected\x00bytes');self.assertEqual(other.read_bytes(),b'outside')
    def test_concurrent_source_change_before_capture_refuses(self):
        def mutate(phase,path):
            if phase=='before-capture': self.file.write_text('concurrently replaced\n')
        r=self.run_projection(hook=mutate);self.assertEqual(r['status'],'failed');self.assertEqual(r['removed'],[]);self.assertEqual(self.file.read_text(),'concurrently replaced\n')
    def test_captured_change_restores_modified_source_without_deleting_it(self):
        def mutate(phase,path):
            if phase=='after-capture': Path(path).write_text('captured concurrent change\n')
        r=self.run_projection(hook=mutate);self.assertEqual(r['status'],'failed');self.assertEqual(r['removed'],[]);self.assertEqual(self.file.read_text(),'captured concurrent change\n');self.assertEqual(r['retained_captures'],[])
    def test_symlink_and_hardlink_refuse_without_following_target(self):
        original=self.file.read_bytes();self.file.unlink();outside=self.base/'outside.ts';outside.write_bytes(original);self.file.symlink_to(outside)
        with self.assertRaises((ValueError,OSError)):p.observe(self.root,'app.ts')
        self.assertEqual(outside.read_bytes(),original);self.file.unlink();os.link(outside,self.file)
        with self.assertRaises(ValueError):p.observe(self.root,'app.ts')
        for name in ('node_modules/child.ts','results/source.ts','../outside.ts','file.wasm'):
            with self.assertRaises(ValueError):p.relative(name)
    def test_changed_ref_approval_and_insufficient_qualified_capacity_refuse(self):
        with self.assertRaises(ValueError):p.qualify(self.root,self.copy,['app.ts'],{})
        raw=json.dumps(self.manifest,sort_keys=True,separators=(',',':')).encode()
        with self.assertRaises(ValueError):p.project(self.manifest,'0'*64,self.base/'s1',1,lambda:None)
        with self.assertRaises(ValueError):p.project(self.manifest,p.digest(raw),self.base/'s2',self.manifest['allocated_source_bytes']+1,lambda:None)
        self.git('update-ref',self.manifest['git']['ref'],'HEAD','HEAD')
        self.git('-c','user.name=Fixture','-c','user.email=fixture@invalid','commit','--allow-empty','-qm','new ref')
        with self.assertRaises(ValueError):self.run_projection()
        self.assertTrue(self.file.exists())
    def test_partial_failure_rolls_back_only_retired_source(self):
        second=self.root/'two.ts';second.write_text('second source\n');(self.copy/'two.ts').write_bytes(second.read_bytes());self.git('add','two.ts');self.git('-c','user.name=Fixture','-c','user.email=fixture@invalid','commit','-qm','second')
        m=p.qualify(self.root,self.copy,['app.ts','two.ts'],{'current_and_prospective':'CLEAR','live_action_authorized':False});m['retirement_authorized']=True
        def stop(phase,path):
            if phase=='before-capture'and path=='two.ts':raise TimeoutError('authored interruption')
        r=self.run_projection(m,hook=stop);self.assertEqual(r['status'],'failed');self.assertEqual(r['removed'],['app.ts']);self.assertEqual(r['rollback']['restored'],['app.ts']);self.assertEqual(self.file.read_bytes(),(self.copy/'app.ts').read_bytes());self.assertEqual(second.read_bytes(),(self.copy/'two.ts').read_bytes())

if __name__=='__main__':unittest.main()
