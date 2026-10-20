"""Authored tiny Git/file handoff fixtures, never an application checkout."""
import hashlib,importlib.util,json,os,shutil,subprocess,tempfile,time,unittest,uuid
from pathlib import Path
spec=importlib.util.spec_from_file_location('ordinary_handoff',Path(__file__).with_name('layout.py'));layout=importlib.util.module_from_spec(spec);spec.loader.exec_module(layout)
class Handoff(unittest.TestCase):
 def setUp(self):
  self.root=Path(tempfile.mkdtemp(prefix='walkthu-ordinary-fixture-',dir='/tmp'));self.hostRoot=Path(tempfile.mkdtemp(prefix='walkthu-ordinary-host-',dir='/tmp'));self.meta=Path('/tmp')/('walkthu-h10-ordinary-fixture-'+uuid.uuid4().hex)
  web=self.root/'apps/web';web.mkdir(parents=True);(web/'next.config.ts').write_text('export default {};\n');(self.root/'.gitignore').write_text('apps/web/.next/\napps/web/next-env.d.ts\n');(web/'.next').mkdir();(web/'.next/prod').write_bytes(b'untouched production output')
  for command in [['git','init','-q'],['git','add','.'],['git','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','authored fixture']]:subprocess.run(command,cwd=self.root,check=True,capture_output=True)
  self.host=self.hostRoot/'host.tsx';self.host.write_text('authored fixture host\n');self.release=self.hostRoot/'whole.json';self.release.write_text('{}\n')
  self.binding={'path':str(self.release),'sha256':layout.sha(self.release),'allOwnedEpochsAbsent':True,'knownOwnedEpochs':[{'pid':2147483646,'start':'0'},{'pid':2147483647,'start':'0'}]}
  self.plan={'schema':'walkthu-h10-ordinary-setup/v1','sourceRoot':str(self.root),'metadataRoot':str(self.meta),'sourceHead':layout.git(self.root,'rev-parse','HEAD'),'productionOutputIdentity':layout.inode(web/'.next'),'canonicalConfigSha256':layout.sha(web/'next.config.ts'),'productionWholeRelease':self.binding,'authoredHost':{'path':str(self.host),'sha256':layout.sha(self.host),'bytes':self.host.stat().st_size}}
 def tearDown(self):
  for p in[self.root,self.meta,self.hostRoot]:shutil.rmtree(p,ignore_errors=True)
 def roundtrip(self,present):
  generated=self.root/'apps/web/next-env.d.ts';original=None
  if present:generated.write_bytes(b'original generated file\n');original=(layout.inode(generated),layout.sha(generated))
  state=layout.setup(self.plan);self.assertFalse((self.root/'apps/web/.next').is_symlink());(self.root/'apps/web/.next/dev').write_bytes(b'dev result');generated.write_bytes(b'dev generated file\n');after={'present':True,'identity':layout.inode(generated),'sha256':layout.sha(generated)}
  result=layout.restore(state,{**self.binding,'generatedNextEnvFinal':after});self.assertTrue(result['restored']);self.assertEqual(layout.inode(self.root/'apps/web/.next'),self.plan['productionOutputIdentity']);self.assertEqual((self.root/'apps/web/.next/prod').read_bytes(),b'untouched production output');self.assertEqual((self.meta/'dev-next/dev').read_bytes(),b'dev result');self.assertFalse((self.root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx').exists())
  if present:self.assertEqual((layout.inode(generated),layout.sha(generated)),original)
  else:self.assertFalse(generated.exists())
 def test_explicit_terminated_release_accepts_only_observed_zombies(self):
  child=os.fork()
  if child==0:os._exit(0)
  try:
   deadline=time.monotonic()+2
   while True:
    fields=Path('/proc',str(child),'stat').read_text().rsplit(')',1)[1].split()
    if fields[0]=='Z':break
    self.assertLess(time.monotonic(),deadline);time.sleep(.01)
   epoch={'pid':child,'start':fields[19]}
   release={**self.binding,'schema':'walkthu-linux-terminated-app-release/v1','allOwnedEpochsAbsent':False,'allOwnedEpochsTerminated':True,'originalVerificationPassed':False,'knownOwnedEpochs':[epoch,self.binding['knownOwnedEpochs'][0]],'unreapedZombieEpochs':[epoch]}
   layout.terminal(release)
   with self.assertRaises(AssertionError):layout.terminal({**release,'unreapedZombieEpochs':[]})
   with self.assertRaises(AssertionError):layout.terminal({**release,'unreapedZombieEpochs':[{'pid':child,'start':str(int(fields[19])+1)}]})
   with self.assertRaises(AssertionError):layout.terminal({**release,'unreapedZombieEpochs':[epoch,{'pid':2147483630,'start':'0'}]})
   with self.assertRaises(AssertionError):layout.terminal({**release,'originalVerificationPassed':True})
   with self.assertRaises(AssertionError):layout.terminal({**self.binding,'knownOwnedEpochs':[epoch,self.binding['knownOwnedEpochs'][0]]})
   own=Path('/proc/self/stat').read_text().rsplit(')',1)[1].split();live={'pid':os.getpid(),'start':own[19]}
   with self.assertRaises(AssertionError):layout.terminal({**release,'knownOwnedEpochs':[live,epoch],'unreapedZombieEpochs':[live,epoch]})
  finally:os.waitpid(child,0)
 def test_original_generated_roundtrip(self):self.roundtrip(True)
 def test_original_absence_roundtrip(self):self.roundtrip(False)
 def test_bad_admission_refuses_before_mutation(self):
  with self.assertRaises(AssertionError):layout.setup({**self.plan,'productionOutputIdentity':None})
  self.assertFalse(self.meta.exists());self.assertEqual(layout.inode(self.root/'apps/web/.next'),self.plan['productionOutputIdentity'])
 def test_live_epoch_and_changed_route_refuse_restore(self):
  state=layout.setup(self.plan);stat=Path('/proc/self/stat').read_text().rsplit(')',1)[1].split();live={**self.binding,'knownOwnedEpochs':[{'pid':os.getpid(),'start':stat[19]},{'pid':2147483647,'start':'0'}],'generatedNextEnvFinal':{'present':False}}
  with self.assertRaises(AssertionError):layout.restore(state,live)
  (self.root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx').write_text('changed')
  with self.assertRaises(AssertionError):layout.restore(state,{**self.binding,'generatedNextEnvFinal':{'present':False}})
  self.assertTrue((self.meta/'production-next/prod').is_file())
if __name__=='__main__':unittest.main()
