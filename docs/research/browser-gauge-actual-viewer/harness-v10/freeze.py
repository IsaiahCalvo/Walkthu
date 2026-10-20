"""SOURCE ONLY: future bounded H10 freeze, no application/Next/browser import.
Requires an exact root-admitted request after production whole release/setup.
Does not create routes, output links, app copies, dependency links or caches.
"""
import argparse,hashlib,json,os,stat,subprocess,time
from pathlib import Path
from common import M,pin,verify_sources,verify_layout,write_json
H=Path(__file__).resolve().parent
SELECTED=['AGENTS.md','.gitignore','.gitattributes','package.json','package-lock.json','apps/web','packages/shared','experiments/visual-features','experiments/ordinal-monocular-vo/vendor','experiments/native-auxiliary-adapter','apps/mobile/modules/walkthu-native-basalt/witness-v2','apps/mobile/tsconfig.json','apps/mobile/package.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.mount.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.final.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.async.json']
STAT_FIELDS=['st_dev','st_ino','st_mode','st_size','st_mtime_ns','st_ctime_ns','st_nlink']
def git(root,*args):
 r=subprocess.run(['git','-c','core.preloadIndex=false',*args],cwd=root,capture_output=True,timeout=10,env={**os.environ,'GIT_OPTIONAL_LOCKS':'0'});assert r.returncode==0 and len(r.stdout)<2*M and len(r.stderr)<M;return r.stdout

# Exact reviewed product snapshots only. Historical replay defaults remain unchanged.
PRODUCT_RUNTIMES={
 '69b85d2423c2402f2d0e54e53f5bef0f7d39ba50':'5051114808a3fbd0559ce4bf86a03fce411a5f0079ccbcf7c104bcef0e4cc42b',
 'a148f9fdde0d6e705a546faab4c039c718ac40fe':'a174126cd64298b9543b02bcf21d1aaf6f6e27117a778abf02b3eec457a051ec',
}
def product_runtime(request,ordinary):
 head=request.get('productRuntimeBase','69b85d2423c2402f2d0e54e53f5bef0f7d39ba50')
 assert head in PRODUCT_RUNTIMES,'unreviewed product runtime'
 assert ordinary or head=='69b85d2423c2402f2d0e54e53f5bef0f7d39ba50','legacy profile remains frozen'
 return head,PRODUCT_RUNTIMES[head]

APPROVED_TEST_DELTAS={'apps/web/src/components/tab-shell/walkthrough-mount.test.tsx','apps/web/src/components/viewer/walkthrough-viewer.smoke.test.tsx'}
def verify_ordinary_product(root,product_head,request):
 rows=request.get('sourceDeltaPins',[]);assert len(rows)<=2 and {row['path']for row in rows}.issubset(APPROVED_TEST_DELTAS)
 changed=git(root,'diff','--name-only','--no-renames',product_head,'HEAD','--',*SELECTED).decode().splitlines()
 assert sorted(changed)==sorted(row['path']for row in rows),'only exact approved test fixture deltas may differ from selected reviewed runtime'
 for row in rows:
  assert row['fromBlob']==git(root,'rev-parse',product_head+':'+row['path']).decode().strip()
  assert row['toBlob']==git(root,'rev-parse','HEAD:'+row['path']).decode().strip()
 return rows

def ordinary_artifact_path(path):
 assert path.is_absolute()and '..'not in path.parts and path.parent in[Path('/tmp'),Path('/dev/shm')]and path.name.startswith('walkthu-h10-')
 assert not path.exists()and not path.is_symlink()
 assert all(not parent.is_symlink()for parent in path.parents),'artifact aliases forbidden'
 return path

def main():
 start=time.monotonic();parser=argparse.ArgumentParser();parser.add_argument('--request',required=True);parser.add_argument('--sha256',required=True);parser.add_argument('--output',required=True);a=parser.parse_args();request=Path(a.request);body=request.read_bytes();assert len(body)<131072 and hashlib.sha256(body).hexdigest()==a.sha256;r=json.loads(body);ordinary=r['schema']=='walkthu-h10-ordinary-freeze-request/v1';assert ordinary or r['schema']=='walkthu-h10-serial-freeze-request/v1';root=Path(r['sourceRoot']);metadata=Path(a.output);assert not metadata.exists()and not metadata.is_symlink()
 if ordinary:ordinary_artifact_path(metadata)
 else:assert metadata.parent.resolve().is_relative_to(Path('/dev/shm'))
 assert root.resolve(strict=True)==root and root.parent==Path('/tmp')and root.name.startswith('walkthu-')
 if not ordinary:assert root==Path('/tmp/walkthu-final-current-source-20261018-a')
 assert git(root,'rev-parse','HEAD').decode().strip()==r['canonicalHead']
 product_head,processing_id=product_runtime(r,ordinary)
 if ordinary:source_delta=verify_ordinary_product(root,product_head,r)
 else:assert r['canonicalHead']==product_head
 state_file=Path(r['setupState']['path']);assert pin(state_file)['sha256']==r['setupState']['sha256'];state=json.loads(state_file.read_bytes());assert state['schema']==('walkthu-h10-ordinary-layout-state/v1'if ordinary else 'walkthu-h10-serial-layout-state/v1')and state['sourceRoot']==str(root)
 logical=root/'apps/web/.next'
 if ordinary:
  layout=state['nextLayout'];physical=logical;assert layout['schema']=='walkthu-h10-ordinary-next-layout/v1'and layout['sourceRoot']==str(root)
 else:
  physical=Path(state['devPhysical']);layout={'schema':'walkthu-h10-owned-next-layout/v2','sourceRoot':str(root),'logical':str(logical),'physical':str(physical),'ownedNamespace':state['devOwnedNamespace'],'rawLinkText':str(physical),'linkIdentity':state['devLinkIdentity'],'targetIdentity':state['devTargetIdentity'],'dependencyBridge':state['dependencyBridge']}
 route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx';assert pin(route)['sha256']==state['routeSha256'];assert not route.is_symlink()and {k:getattr(route.lstat(),v)for k,v in[('device','st_dev'),('inode','st_ino')]}==state['routeIdentity']
 dep=pin(r['dependencies']['path']);assert dep['sha256']==r['dependencies']['sha256'];manifest=json.loads(Path(dep['path']).read_bytes());assert 60000<=len(manifest['files'])<=(100000 if ordinary else 80000)
 # Capture all dependency identities only AFTER all final materialization links.
 # Original source/target bodies and existing stat fields are also verified by
 # verify_sources below. Raw links are inventoried without following them.
 identities=[]
 for row in manifest['files']:
  path=Path(row['target']);assert path.is_relative_to(root)and not path.is_symlink();st=path.stat();assert stat.S_ISREG(st.st_mode);identities.append({'path':str(path),'stat':{key:getattr(st,key)for key in STAT_FIELDS}})
 links=[]
 for relative in['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
  for directory,dirs,files in os.walk(root/relative,followlinks=False):
   for name in dirs+files:
    path=Path(directory)/name
    if path.is_symlink():
     target=path.resolve(strict=True);assert target.is_relative_to(root);links.append({'path':str(path),'raw':os.readlink(path),'target':str(target)})
 sources=[]
 for item in git(root,'ls-files','--stage','-z','--',*SELECTED).split(b'\0'):
  if not item:continue
  header,relative=item.split(b'\t',1);mode,blob,stage=header.split();assert stage==b'0'and mode in[b'100644',b'100755'];path=root/os.fsdecode(relative);assert not path.is_symlink()and path.is_file();data=path.read_bytes();assert hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest().encode()==blob,'tracked body differs from canonical Git blob';sources.append(pin(path))
 for path in sorted(H.iterdir()):
  if path.suffix in['.py','.cjs']:sources.append(pin(path))
 if ordinary:
  for path in sorted((H.parent.parent/'browser-gauge-ordinary-cloud').glob('*.py')):sources.append(pin(path))
 for path in[request,state_file,Path(r['authoredHost'])]:sources.append(pin(path))
 node={'path':'/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node','sha256':'fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'}
 python={'path':'/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12','sha256':'fa67443527ed9647f760d807e2a38f26340757123e643c4639cf273ed15d5ea7'}
 chrome=Path(r['chromium']['path'])if ordinary else Path('/workspace/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell');chrome_pin=pin(chrome);assert chrome_pin['sha256']==(r['chromium']['sha256']if ordinary else '22d72b589f908111fa29ff4e61ead8a0601e925177f59c70e2e851c22e9b1886')
 tools=[chrome_pin]
 for tool in[node,python]:
  actual=pin(tool['path']);assert actual['sha256']==tool['sha256'];tool.update(actual);tools.append(actual)
 playwright=r['playwrightModule']if ordinary else '/workspace/Survey/node_modules/playwright';assert Path(playwright).is_absolute()
 for package in[playwright,str(Path(playwright).with_name('playwright-core'))]:
  assert Path(package).is_dir()and not Path(package).is_symlink()and Path(package).resolve(strict=True)==Path(package)
  for directory,dirs,files in os.walk(package,followlinks=False):
   for name in dirs:assert not(Path(directory)/name).is_symlink()
   for name in files:
    path=Path(directory)/name;assert not path.is_symlink()and stat.S_ISREG(path.stat().st_mode);tools.append(pin(path))
 assert len(tools)<8192 and sum(v['bytes']for v in tools)<512*M
 owner=pin('/workspace/scratch/indoor-runtime/experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py');tools.append(owner)
 assert time.monotonic()-start<120
 metadata.mkdir(mode=0o700);identity_path=metadata/'dependency-identities.json';alias_path=metadata/'dependency-links.json';write_json(identity_path,identities);write_json(alias_path,links)
 external=Path(r['externalRoot']);assert not external.exists()and not external.is_symlink()and not physical.is_relative_to(external)and not external.is_relative_to(physical)
 if ordinary:ordinary_artifact_path(external)
 else:assert external.parent.resolve().is_relative_to(Path('/dev/shm'))
 route_relative=str(route.relative_to(root));dirty=git(root,'status','--porcelain','--untracked-files=all','--','apps','packages','experiments/visual-features','experiments/native-auxiliary-adapter',route_relative).decode().rstrip().splitlines();assert dirty==['?? '+route_relative]
 config=pin(root/'apps/web/next.config.ts');assert config['sha256']==state['canonicalConfigSha256']
 network=['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','http_proxy','https_proxy','all_proxy','no_proxy','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','REQUESTS_CA_BUNDLE','CURL_CA_BUNDLE']
 v={'schema':'walkthu-browser-gauge-real-worker-execution/v1','status':'source-frozen-actual-browser-UNRUN','app_base':r['canonicalHead']if ordinary else product_head,'product_runtime_base':product_head,'source_head':r['canonicalHead'],'source_root':str(root),'harness_root':str(H),'protected_main':'/workspace/scratch/indoor-runtime','external_root':str(external),'canonical_config':config,'next_layout':layout,'source_pins':sources,'tool_pins':tools,'node':node,'python':python,'owner':owner,'common':pin(H/'common.py'),'entry_sha256':pin(H/'run.py')['sha256'],'publisher_sha256':pin(H/'publish.py')['sha256'],'dependency_manifest':dep,'dependency_links':pin(alias_path),'dependency_identity_manifest':pin(identity_path),'generated_route':pin(route),'authored_host':pin(r['authoredHost']),'authored_route_relative':route_relative,'expected_product_dirty_lines':dirty,'app_trees':{p:git(root,'rev-parse','HEAD:'+p).decode().strip()for p in['apps/web','packages/shared','experiments/visual-features','experiments/ordinal-monocular-vo/vendor','experiments/native-auxiliary-adapter','apps/mobile/modules/walkthu-native-basalt/witness-v2']},'playwright_module':playwright,'chromium_metadata':{'path':str(chrome),'stat':{k:getattr(chrome.stat(),k)for k in['st_dev','st_ino','st_size','st_mtime_ns']},'expected_sha256':chrome_pin['sha256']},'cpu_affinity':[2,3,4],'own_growth_bytes':r.get('ownGrowthBytes',4*1024**3)if ordinary else 4*1024**3,'internal_margin_bytes':1024**3,'budgets_s':[350,30,30,10],'whole_s':420,'joint_memory_ceiling_bytes':15*1024**3,'next_output_cap_bytes':r['nextOutputCapBytes']if ordinary else 256*M,'external_output_cap_bytes':128*M,'source_admission_free_bytes':r['sourceAdmissionFreeBytes'],'devshm_admission_free_bytes':r['devshmAdmissionFreeBytes'],'inherited_public_network_variables':network,'server_network_policy':'Genuine official free font GETs using normal public proxy/CA; not an OS network sandbox. Browser exact loopback GET/HEAD only. No customer credentials/assets.','bundler':'Actual default Next dev/Turbopack and canonical unmodified config including its default dev cache. NEW authenticated devshm.next target, actual dev layout and cache size UNKNOWN until real run; hard256MiB cap.','numericalChanges':True,'authoredInputPolicy':'Same H9 scenes/path/requested3s windows/readiness1100ms/two independent cases; raw input ledger records actual pre-post graphs externally with measured overhead, not injected measurements.','tool_closure_limit':'Complete explicit consumed tracked-source closure with Gitblob+SHA pins, full installed dependency bodies+fresh stat/nlink+raw alias texts, Node/Python/Chrome and all Playwright package bodies. Ancillary OS/browser libraries trusted; not whole-machine attestation.'}
 assert v['source_admission_free_bytes']>=544*M and v['devshm_admission_free_bytes']>=672*M
 if ordinary:
  assert 256*M<=v['next_output_cap_bytes']<=2*1024**3 and v['own_growth_bytes']in[4*1024**3,6*1024**3]
  v['canonical_source_delta']=source_delta
  v['numerical_processing_id']=processing_id
  v['bundler']='Actual default Next dev/Turbopack, canonical unmodified config and ordinary owned apps/web/.next directory; no output bridge or config/cache override. Support UNKNOWN until actual run.'
 verify_layout(v,require_empty=True);verify_sources(v);assert time.monotonic()-start<150;plan=metadata/'execution-plan.json';write_json(plan,v);assert plan.stat().st_size<4*M
 receipt={'passed':True,'authority':'Source/tool/dependency/layout freeze only, no application/browser/Worker executed','requestSha256':a.sha256,'plan':pin(plan),'sourceHead':r['canonicalHead'],'sourcePins':len(sources),'toolPins':len(tools),'dependencyRows':len(identities),'rawAliasRows':len(links),'elapsedS':time.monotonic()-start,'metadataAdmissionCapS':150,'actualBrowserWholeS':420,'defaultDevOutputSupport':'UNKNOWN'};write_json(metadata/'receipt.json',receipt);print(json.dumps(receipt))
if __name__=='__main__':main()
