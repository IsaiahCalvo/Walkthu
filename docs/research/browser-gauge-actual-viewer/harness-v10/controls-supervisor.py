"""Authored serial-root/default-config guard controls; no application import."""
import tempfile,unittest,os,json,sys
from unittest.mock import patch
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
import common
class SupervisorPolicy(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='walkthu-h10-supervisor-authored-',dir='/dev/shm');self.base=Path(self.temp.name);self.root=self.base/'released-app';self.web=self.root/'apps/web';self.web.mkdir(parents=True)
  self.external=self.base/'external-harness';self.external.mkdir();self.host=self.external/'host.tsx';self.host.write_text('export default function Authored(){return null}\n')
  self.route=self.web/'src/app/dev/browser-gauge-actual-viewer/page.tsx';self.route.parent.mkdir(parents=True);self.route.write_bytes(self.host.read_bytes());self.config=self.web/'next.config.ts';self.config.write_text('export default {experimental:{}};\n')
  self.namespace=self.base/'new-output';self.output=self.namespace/'fresh';self.output.mkdir(parents=True);self.logical=self.web/'.next';self.logical.symlink_to(self.output,target_is_directory=True)
  self.dep=self.root/'node_modules/authored-fixture/module.cjs';self.dep.parent.mkdir(parents=True);self.dep.write_bytes(b'authored dependency fixture');manifest=self.external/'deps.json';manifest.write_text(json.dumps({'files':[{'target':str(self.dep),'sha256':common.pin(self.dep)['sha256'],'bytes':self.dep.stat().st_size,'stat':{}}],'aliases':{}}));links=self.external/'aliases.json';links.write_text('[]');identities=self.external/'dependency-identities.json';identities.write_text(json.dumps([{'path':str(self.dep),'stat':{k:getattr(self.dep.stat(),k)for k in['st_dev','st_ino','st_size','st_mtime_ns','st_ctime_ns','st_nlink']}}]))
  bridge=self.namespace/'node_modules';bridge.symlink_to(self.root/'node_modules',target_is_directory=True)
  self.plan={'source_root':str(self.root),'protected_main':str(self.base/'protected-main'),'source_pins':[],'tool_pins':[],'generated_route':common.pin(self.route),'authored_host':common.pin(self.host),'canonical_config':common.pin(self.config),'dependency_manifest':common.pin(manifest),'dependency_links':common.pin(links),'dependency_identity_manifest':common.pin(identities),'next_layout':{'schema':'walkthu-h10-owned-next-layout/v2','sourceRoot':str(self.root),'logical':str(self.logical),'physical':str(self.output),'ownedNamespace':str(self.namespace),'rawLinkText':str(self.output),'linkIdentity':common._LAYOUT.identity(self.logical,False),'targetIdentity':common._LAYOUT.identity(self.output),'dependencyBridge':{'path':str(bridge),'raw':str(self.root/'node_modules'),'target':str(self.root/'node_modules'),'identity':common._LAYOUT.identity(bridge,False),'targetIdentity':common._LAYOUT.identity(self.root/'node_modules')}}}
 def tearDown(self):self.temp.cleanup()
 def test_external_harness_with_exact_canonical_config_and_owned_output_is_accepted(self):
  self.assertFalse(self.host.is_relative_to(self.root));common.verify_sources(self.plan);self.assertEqual(common.verify_layout(self.plan,True),self.output)
  (self.output/'authored-generated-output').write_bytes(b'fixture');self.assertEqual(common.next_output_size(self.plan),7)
 def test_cache_override_or_output_retarget_cannot_hide_behind_canonical_claim(self):
  original=self.config.read_bytes();self.config.write_bytes(original+b'// injected override\n')
  with self.assertRaises(ValueError):common.verify_sources(self.plan)
  self.config.write_bytes(original);elsewhere=self.base/'elsewhere';elsewhere.mkdir();self.logical.unlink();self.logical.symlink_to(elsewhere,target_is_directory=True)
  with self.assertRaises(AssertionError):common.verify_sources(self.plan)
 def test_authored_route_must_match_external_host_and_environment_is_refused(self):
  self.route.write_bytes(self.host.read_bytes()+b'// changed\n')
  # Re-pinning a changed route does not make it equal the authorized host.
  self.plan['generated_route']=common.pin(self.route)
  with self.assertRaises(ValueError):common.verify_sources(self.plan)
  self.route.write_bytes(self.host.read_bytes());self.plan['generated_route']=common.pin(self.route);(self.web/'.env.local').write_text('AUTHORED_ONLY=1\n')
  with self.assertRaises(ValueError):common.verify_sources(self.plan)
 def test_sanitized_child_environment_keeps_task_paths_without_home_or_secrets(self):
  plan={'node':{'path':'/authored/node/bin/node'},'inherited_public_network_variables':['HTTPS_PROXY','SSL_CERT_FILE']}
  with patch.dict(os.environ,{'HOME':'/authored/personal-home','EXPO_TOKEN':'AUTHORED_SECRET_NOT_COPIED','NODE_OPTIONS':'AUTHORED_PRELOAD_NOT_COPIED','HTTPS_PROXY':'http://authored-proxy.invalid','SSL_CERT_FILE':'/authored/ca.pem'},clear=True):
   env=common.child_environment(plan,self.external/'tmp',self.external/'cache')
  self.assertNotIn('HOME',env);self.assertNotIn('EXPO_TOKEN',env);self.assertEqual(env['HTTPS_PROXY'],'http://authored-proxy.invalid');self.assertEqual(env['SSL_CERT_FILE'],'/authored/ca.pem');self.assertEqual(env['TMPDIR'],str(self.external/'tmp'));self.assertEqual(env['XDG_CACHE_HOME'],str(self.external/'cache'));self.assertEqual(env['NODE_OPTIONS'],'--max-old-space-size=1536')
  with self.assertRaises(ValueError):common.child_environment({**plan,'inherited_public_network_variables':['HOME']},self.external/'tmp',self.external/'cache')
 def test_same_body_new_hardlink_is_identity_drift_after_freeze(self):
  common.verify_sources(self.plan);before=common.pin(self.dep)['sha256'];os.link(self.dep,self.external/'new-authored-alias');self.assertEqual(common.pin(self.dep)['sha256'],before)
  with self.assertRaises(ValueError):common.verify_sources(self.plan)
if __name__=='__main__':unittest.main()
