"""MIT. Tiny authored fixtures only; no SDK, AVD, image or network input."""
import hashlib,io,json,os,stat,struct,sys,unittest,uuid,zipfile
from pathlib import Path
from sparse_sdk import Restore,eligible,verify_tree,relative
from stream_zip32 import extract

HERE=Path(__file__).resolve().parent
OUT=Path('/tmp/walkthu-sdk-sparse-authored-v2')

class Forward(io.BytesIO):
    def seek(self,*a):raise AssertionError('archive-stream-must-never-seek')
    def seekable(self):return False
    def read(self,n=-1):
        if not 0<n<=65536:raise AssertionError('bounded-stream-read')
        return super().read(min(n,97))

class DescriptorOutput(io.BytesIO):
    def seek(self,*a):raise OSError('forward-only-ZIP-output')
    def seekable(self):return False

def fixture(files,descriptor=False,stored=False):
    sink=DescriptorOutput()if descriptor else io.BytesIO()
    with zipfile.ZipFile(sink,'w',compression=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED)as z:
        for name,data,mode in files:
            info=zipfile.ZipInfo(name);info.create_system=3;info.external_attr=((stat.S_IFDIR if name.endswith('/')else stat.S_IFREG)|mode)<<16;info.compress_type=zipfile.ZIP_STORED if stored else zipfile.ZIP_DEFLATED
            z.writestr(info,data)
    return sink.getvalue()

def setup(raw,files,cap=2*1024**2):
    root=OUT/uuid.uuid4().hex;expected={n:{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest(),'mode':mode}for n,data,mode in files};packages={'authored':{'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()}}
    r=Restore(root,expected,packages,cap)
    spec={'members':{n:n for n,_,_ in files},'directories':sorted({str(p)+'/'for n,_,_ in files for p in Path(n).parents if str(p)!='.'})}
    spec['directories']=[p.rstrip('/')for p in spec['directories']]
    return r,spec,expected,packages

class Controls(unittest.TestCase):
    @classmethod
    def setUpClass(cls):OUT.mkdir(exist_ok=False)
    def run_good(self,files,descriptor=False,stored=False):
        raw=fixture(files,descriptor,stored);r,s,e,p=setup(raw,files);result=extract(Forward(raw),r,'authored',s)
        self.assertFalse(result['full_archive_retained']);r.finalize();self.assertTrue(eligible(r.root,e,p));return r
    def test_zero_runs_nonzero_and_trailing_zero_exact_length(self):
        files=[('bin/tool',b'X'*4096+bytes(8192)+b'Y'*7+bytes(70000),0o755)]
        r=self.run_good(files);p=r.root/'sdk/bin/tool';self.assertEqual(p.read_bytes(),files[0][1]);self.assertEqual(p.stat().st_size,len(files[0][1]));self.assertEqual(stat.S_IMODE(p.stat().st_mode),0o755)
    def test_fully_zero_file_logical_hash_and_size(self):
        r=self.run_good([('zero',bytes(131072),0o644)]);self.assertEqual((r.root/'sdk/zero').stat().st_size,131072)
    def test_nonzero_preserved_stored(self):self.run_good([('a',bytes(range(256))*32,0o644)],stored=True)
    def test_deflate_descriptor_forward_stream(self):self.run_good([('a',bytes(130000),0o644),('b',b'data',0o755)],descriptor=True)
    def test_stored_descriptor_forward_stream(self):self.run_good([('a',b'abcdef',0o644)],descriptor=True,stored=True)
    def test_wrong_archive_hash_is_ineligible(self):
        f=[('a',b'x',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);r.packages['authored']['sha256']='0'*64
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_wrong_member_hash_is_ineligible(self):
        f=[('a',b'x',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);r.expected['a']['sha256']='0'*64
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_wrong_size_fails_before_eligibility(self):
        f=[('a',b'xx',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);r.expected['a']['bytes']=1
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_crc_corruption_fails_even_if_archive_hash_rebound(self):
        f=[('a',b'abcd',0o644)];raw=bytearray(fixture(f,stored=True));raw[31]^=1;raw=bytes(raw);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_path_traversal_rejected(self):
        for n in ['../escape','a/../escape','/absolute','a\\escape','a//b','a/./b','x\0y']:
            with self.assertRaises(ValueError):relative(n)
    def test_archive_traversal_rejected(self):
        raw=fixture([('../escape',b'x',0o644)]);r,s,e,p=setup(raw,[('safe',b'x',0o644)])
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_archive_symlink_mode_rejected_without_creating_link(self):
        f=[('a',b'target',0o644)];raw=bytearray(fixture(f));at=raw.index(b'PK\x01\x02');raw[at+38:at+42]=struct.pack('<I',(stat.S_IFLNK|0o777)<<16);raw=bytes(raw);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse((r.root/'sdk/a').is_symlink());self.assertFalse(eligible(r.root,e,p))
    def test_symlink_parent_cannot_write_outside(self):
        f=[('sub/a',b'x',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);outside=OUT/('outside-'+uuid.uuid4().hex);outside.mkdir();(r.root/'sdk/sub').symlink_to(outside,target_is_directory=True)
        with self.assertRaises((ValueError,OSError)):extract(Forward(raw),r,'authored',s)
        self.assertEqual(list(outside.iterdir()),[])
    def test_allocation_cap_leaves_partial_ineligible(self):
        f=[('a',bytes(range(256))*128,0o644)];raw=fixture(f);r,s,e,p=setup(raw,f,cap=24576)
        with self.assertRaises(RuntimeError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p));self.assertEqual(json.loads((r.root/'state.json').read_bytes())['status'],'failed-partial-ineligible')
    def test_partial_archive_truncation_never_eligible(self):
        f=[('a',b'data',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw[:-12]),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
        with self.assertRaises(ValueError):r.finalize()
    def test_missing_package_and_member_no_eligibility(self):
        f=[('a',b'data',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):r.finalize()
        self.assertFalse(eligible(r.root,e,p))
    def test_duplicate_member_rejected(self):
        f=[('a',b'data',0o644)];raw=fixture(f+f);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_central_local_disagreement_rejected(self):
        f=[('a',b'data',0o644)];raw=bytearray(fixture(f));at=raw.index(b'PK\x01\x02');raw[at+42:at+46]=struct.pack('<I',1);raw=bytes(raw);r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
    def test_postclosure_payload_or_rights_mutation_refuses(self):
        f=[('a',b'data',0o644)];r=self.run_good(f);e=r.expected;p=r.packages
        (r.root/'sdk/a').chmod(0o755);self.assertFalse(eligible(r.root,e,p));(r.root/'sdk/a').chmod(0o644);(r.root/'sdk/a').write_bytes(b'DATA');self.assertFalse(eligible(r.root,e,p))
    def test_foreign_postclosure_file_rejected(self):
        r=self.run_good([('a',b'data',0o644)]);(r.root/'sdk/extra').write_bytes(b'x');self.assertFalse(eligible(r.root,r.expected,r.packages))
    def test_wrong_publisher_SHA1_refuses(self):
        f=[('a',b'x',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);r.packages['authored']['sha1']='0'*40
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_encryption_and_ZIP64_explicitly_unsupported(self):
        f=[('a',b'x',0o644)]
        for offset,value in [(6,1),(4,45)]:
            raw=bytearray(fixture(f));raw[offset:offset+2]=struct.pack('<H',value);raw=bytes(raw);r,s,e,p=setup(raw,f)
            with self.assertRaisesRegex(ValueError,'unsupported'):extract(Forward(raw),r,'authored',s)
    def test_extra_bytes_after_EOCD_refuse(self):
        f=[('a',b'x',0o644)];raw=fixture(f)+b'extra';r,s,e,p=setup(raw,f)
        with self.assertRaises(ValueError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p))
    def test_directory_and_exact_rights_preserved(self):
        f=[('d/a',b'x',0o755)];raw=fixture([('d/',b'',0o755)]+f);r,s,e,p=setup(raw,f);extract(Forward(raw),r,'authored',s);r.finalize();self.assertTrue(eligible(r.root,e,p))
    def test_mismatching_central_rights_refuse(self):
        f=[('a',b'x',0o644)];raw=fixture([('a',b'x',0o755)]);r,s,e,p=setup(raw,f)
        with self.assertRaisesRegex(ValueError,'rights'):extract(Forward(raw),r,'authored',s)
    def test_multiple_archives_require_complete_union(self):
        f=[('a',b'x',0o644),('b',b'y',0o644)];raw=fixture(f[:1]);r,s,e,p=setup(raw,f);second=fixture(f[1:]);r.packages={'one':{'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest()},'two':{'bytes':len(second),'sha256':hashlib.sha256(second).hexdigest()}}
        extract(Forward(raw),r,'one',{'members':{'a':'a'},'directories':[]});self.assertFalse(eligible(r.root,e,r.packages))
        extract(Forward(second),r,'two',{'members':{'b':'b'},'directories':[]});r.finalize();self.assertTrue(eligible(r.root,e,r.packages))
    def test_official_metadata_keeps_all434_modes_hashes_sizes(self):
        p=json.loads((HERE/'official-plan.json').read_bytes());self.assertEqual(len(p['expected']),434);self.assertEqual(sum(v['bytes']for v in p['expected'].values()),2703224655);self.assertEqual(sorted(x['expected_files']for x in p['packages'].values()),[12,24,398]);self.assertFalse(p['actual_execution_authorized'])
    def test_joint_budget_charges_warm_source_and_inside_floor(self):
        from restore_official import joint_forecast
        guest=4820930560;warm=1024**3;cap=1024**3;own=64*1024**2;floor=1024**3
        base=15*1024**3-guest-warm-cap-own-floor
        with self.assertRaises(RuntimeError):joint_forecast(base,0,cap,guest,warm,0)
        self.assertEqual(joint_forecast(base-1,0,cap,guest,warm,0),15*1024**3-1)
        self.assertEqual(joint_forecast(base-1+4096,4096,cap,guest,warm,0),15*1024**3-1)
        for invalid in(None,0,True):
            with self.assertRaises(ValueError):joint_forecast(0,0,cap,guest,invalid,0)
    def test_CLI_metadata_default_never_opens_network_or_root(self):
        import restore_official
        old=sys.argv;sys.argv=['restore','--plan','/nonexistent','--plan-sha256','0','--root-grant','/nonexistent','--root-grant-sha256','0']
        try:
            with self.assertRaisesRegex(RuntimeError,'metadata-only'):restore_official.main()
        finally:sys.argv=old
    def test_exact_runtime_source_pin_refuses_changed_hash(self):
        import restore_official
        p=json.loads((HERE/'official-plan.json').read_bytes());restore_official.check_runtime_sources(p)
        p['runtime_source_pins'][0]['sha256']='0'*64
        with self.assertRaises(ValueError):restore_official.check_runtime_sources(p)
    def test_unknown_guard_failure_preserves_failed_state(self):
        f=[('a',b'data',0o644)];raw=fixture(f);r,s,e,p=setup(raw,f);r.guard=lambda:(_ for _ in()).throw(RuntimeError('authored-resource-unknown'))
        with self.assertRaises(RuntimeError):extract(Forward(raw),r,'authored',s)
        self.assertFalse(eligible(r.root,e,p));self.assertEqual(json.loads((r.root/'state.json').read_bytes())['status'],'failed-partial-ineligible')

if __name__=='__main__':unittest.main()
