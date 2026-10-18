"""Authored serial ownership fixtures only; no app/Next process or real output."""
import importlib.util,json,os,shutil,subprocess,tempfile,unittest,uuid
from pathlib import Path
spec=importlib.util.spec_from_file_location('h10_serial_authored',Path(__file__).with_name('serial-layout.py'));module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class SerialLayout(unittest.TestCase):
 def setUp(self):
  self.root=Path(tempfile.mkdtemp(prefix='walkthu-h10-authored-source-',dir='/tmp'));self.data=Path(tempfile.mkdtemp(prefix='walkthu-h10-authored-data-',dir='/dev/shm'));self.web=self.root/'apps/web';self.web.mkdir(parents=True);self.config=self.web/'next.config.ts';self.config.write_text('export default {}\n');(self.root/'package.json').write_text('{}\n');(self.root/'node_modules').mkdir()
  env={'PATH':'/usr/bin:/bin','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','GIT_CONFIG_SYSTEM':'/dev/null'}
  for argv in[['git','init','-q'],['git','add','apps/web/next.config.ts','package.json'],['git','-c','user.name=Authored fixture','-c','user.email=authored@example.invalid','-c','core.hooksPath=/dev/null','commit','-q','--no-gpg-sign','-m','authored']]:subprocess.run(argv,cwd=self.root,env=env,check=True,capture_output=True,timeout=2)
  self.production=self.data/'production-output';self.production.mkdir();(self.production/'unique-authored-build').write_bytes(b'preserve-production');self.logical=self.web/'.next';self.logical.symlink_to(self.production,target_is_directory=True)
  # Ignore only the same generated names in this tiny authored repo. The actual
  # product uses its own canonical tracked .gitignore, unchanged by this helper.
  (self.root/'.git/info/exclude').write_text('apps/web/.next\napps/web/next-env.d.ts\n')
  self.host=self.data/'host.tsx';self.host.write_text('export default function Authored(){return null}\n');self.release=self.data/'authored-release.json';self.release.write_text('{"authored":true}\n');self.meta=Path('/tmp')/('walkthu-h10-owned-link-metadata-'+str(uuid.uuid4()));self.namespace=Path('/dev/shm')/('walkthu-h10-owned-next-'+str(uuid.uuid4()));self.route=self.web/'src/app/dev/browser-gauge-actual-viewer/page.tsx'
  self.plan={'schema':'walkthu-h10-serial-layout-setup/v1','sourceRoot':str(self.root),'linkMetadataRoot':str(self.meta),'devOwnedNamespace':str(self.namespace),'devPhysical':str(self.namespace/'next'),'canonicalHead':module.git(self.root,'rev-parse','HEAD'),'canonicalConfigSha256':module.sha(self.config),'authoredHost':{'path':str(self.host),'sha256':module.sha(self.host),'bytes':self.host.stat().st_size},'productionLink':{'identity':module.inode(self.logical),'raw':str(self.production),'physical':str(self.production),'targetIdentity':module.inode(self.production)},'productionWholeRelease':{'path':str(self.release),'sha256':module.sha(self.release)}}
  # Deliberately authored impossible PIDs test the refusal mechanism; this is
  # not evidence that any actual app/owner process has terminated.
  self.terminal={'path':str(self.release),'sha256':module.sha(self.release),'allOwnedEpochsAbsent':True,'knownOwnedEpochs':[{'pid':2147483645,'start':'1'},{'pid':2147483646,'start':'1'}]}
 def tearDown(self):
  for path in[self.root,self.data,self.meta,self.namespace]:
   if path.exists():shutil.rmtree(path)
 def terminal_for_generated(self):
  p=self.web/'next-env.d.ts';return{**self.terminal,'generatedNextEnvFinal':{'present':p.exists(),**({'identity':module.inode(p),'sha256':module.sha(p)}if p.exists()else{})}}
 def test_roundtrip_retains_both_link_inodes_and_unique_outputs_and_only_removes_authored_route(self):
  (self.web/'next-env.d.ts').write_bytes(b'authored-production-variant');state=module.setup(self.plan);dev_inode=module.inode(self.logical);(self.namespace/'next/unique-authored-dev').write_bytes(b'preserve-dev');(self.web/'next-env.d.ts').write_bytes(b'authored-dev-variant')
  result=module.restore(state,self.terminal_for_generated());self.assertTrue(result['restored']);self.assertEqual(module.inode(self.logical),self.plan['productionLink']['identity']);self.assertEqual(module.inode(self.meta/'dev-next-link'),dev_inode);self.assertEqual((self.production/'unique-authored-build').read_bytes(),b'preserve-production');self.assertEqual((self.namespace/'next/unique-authored-dev').read_bytes(),b'preserve-dev');self.assertFalse(self.route.exists());self.assertEqual((self.web/'next-env.d.ts').read_bytes(),b'authored-production-variant');self.assertEqual((self.meta/'dev-next-env.d.ts').read_bytes(),b'authored-dev-variant');self.assertEqual(module.inode(self.web/'next-env.d.ts'),state['generatedNextEnv']['originalIdentity'])
 def test_existing_route_refused_before_first_mutation(self):
  self.route.parent.mkdir(parents=True);self.route.write_bytes(b'authored-existing-do-not-overwrite')
  with self.assertRaises(AssertionError):module.setup(self.plan)
  self.assertFalse(self.meta.exists());self.assertFalse(self.namespace.exists());self.assertEqual(module.inode(self.logical),self.plan['productionLink']['identity']);self.assertEqual(self.route.read_bytes(),b'authored-existing-do-not-overwrite')
 def test_changed_route_or_live_epoch_refuses_cleanup_without_touching_links_or_route(self):
  state=module.setup(self.plan);self.route.write_bytes(b'authored-unexpected-change')
  with self.assertRaises(AssertionError):module.restore(state,self.terminal_for_generated())
  self.assertTrue(self.route.exists());self.assertEqual(module.inode(self.logical),state['devLinkIdentity']);self.assertTrue((self.meta/'production-next-link').is_symlink())
  self.route.write_bytes(self.host.read_bytes());current=Path('/proc/self/stat').read_text().rsplit(')',1)[1].split()[19];terminal={**self.terminal_for_generated(),'knownOwnedEpochs':[{'pid':os.getpid(),'start':current},self.terminal['knownOwnedEpochs'][0]]}
  with self.assertRaises(AssertionError):module.restore(state,terminal)
  self.assertTrue(self.route.exists());self.assertEqual(module.inode(self.logical),state['devLinkIdentity'])
 def test_original_generated_absence_is_restored_and_dev_variant_retained(self):
  state=module.setup(self.plan);self.assertFalse((self.web/'next-env.d.ts').exists());(self.web/'next-env.d.ts').write_bytes(b'authored-new-dev-generated');dev_identity=module.inode(self.web/'next-env.d.ts');terminal=self.terminal_for_generated();bad={**terminal,'generatedNextEnvFinal':{**terminal['generatedNextEnvFinal'],'sha256':'0'*64}}
  with self.assertRaises(AssertionError):module.restore(state,bad)
  self.assertTrue((self.web/'next-env.d.ts').exists());module.restore(state,terminal);self.assertFalse((self.web/'next-env.d.ts').exists());self.assertEqual(module.inode(self.meta/'dev-next-env.d.ts'),dev_identity)
 def test_shared_generated_original_is_refused_before_any_mutation(self):
  generated=self.web/'next-env.d.ts';generated.write_bytes(b'authored-shared-original');os.link(generated,self.root/'.git/shared-original-alias')
  with self.assertRaises(AssertionError):module.setup(self.plan)
  self.assertFalse(self.meta.exists());self.assertFalse(self.namespace.exists());self.assertEqual(module.inode(self.logical),self.plan['productionLink']['identity'])
if __name__=='__main__':unittest.main()
