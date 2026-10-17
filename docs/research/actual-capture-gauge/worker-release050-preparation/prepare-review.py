import os,sys,json,hashlib,base64,urllib.request,subprocess,time
from pathlib import Path
from urllib.parse import urlparse
sourceRoot=Path('/tmp/walkthu-actual-capture-gauge');root=Path('/tmp/walkthu-phone-worker050-stage');lab=root/'experiments/iphone-motion-check';out=Path('/tmp/walkthu-phone-worker050-review');out.mkdir(exist_ok=False)
origin='https://walkthu-phone-lab.vercel.app'
def sha(b):return hashlib.sha256(b).hexdigest()
def get(path,limit):
 url=origin+path
 with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Walkthu-free-release-audit/0.5'}),timeout=20) as response:
  if response.status!=200:raise RuntimeError('HTTP status')
  u=urlparse(response.geturl())
  if u.scheme!='https' or u.netloc!='walkthu-phone-lab.vercel.app' or u.username or u.password:raise RuntimeError('origin mismatch')
  body=response.read(limit+1)
  if len(body)>limit:raise RuntimeError('HTTP body budget')
  return body,dict(response.headers)
old_bytes,old_headers=get('/manifest.json',65536);old=json.loads(old_bytes)
old_safe_headers={k.lower():v for k,v in old_headers.items() if k.lower() in ['expo-protocol-version','cache-control','content-type']}
assert old_safe_headers.get('expo-protocol-version')=='0'
assert old['runtimeVersion']=='exposdk:57.0.0' and old['extra']['scopeKey']=='@anonymous/walkthu-motion-check-selfhosted'
old_asset=old['launchAsset'];old_url=urlparse(old_asset['url']);old_key=old_asset['key']
assert len(old_key)==64 and all(c in '0123456789abcdef' for c in old_key)
assert old_url.scheme=='https' and old_url.netloc=='walkthu-phone-lab.vercel.app' and old_url.path==f'/bundles/{old_key}.js' and not old_url.query and not old_url.fragment
old_bundle,_=get(old_url.path,2*1024**2);assert sha(old_bundle)==old_key
old_qr,_=get('/phone-qr.png',32768);assert sha(old_qr)=='dbe98e9d77810e35ac92e44c7f329077c57bdada956d78a6c4c97226e1467daa'
(out/'old-manifest.json').write_bytes(old_bytes);(out/'old-qr.png').write_bytes(old_qr)
assert not (lab/'phone-site').exists() and not (lab/'dist-phone').exists() and not (lab/'phone-link.json').exists()
(lab/'dist-phone').symlink_to('/tmp/walkthu-gauge-worker-export-final/ios',target_is_directory=True)
env=dict(os.environ);env.update({'CI':'1','EXPO_OFFLINE':'1','EXPO_NO_TELEMETRY':'1','TMPDIR':'/tmp/walkthu-gauge-worker-export-final/tmp'})
with (out/'prepare.txt').open('wb') as log:
 p=subprocess.run(['node','--max-old-space-size=128','prepare-static-phone.mjs'],cwd=lab,env=env,stdout=log,stderr=subprocess.STDOUT,timeout=40)
assert p.returncode==0
site=lab/'phone-site';new_bytes=(site/'manifest.json').read_bytes();new=json.loads(new_bytes)
assert new['runtimeVersion']==old['runtimeVersion'] and new['extra']['scopeKey']==old['extra']['scopeKey']
assert new['extra']['expoClient']['version']=='0.5.0' and new['assets']==[]
new_asset=new['launchAsset'];new_key=new_asset['key'];new_bundle=(site/'bundles'/f'{new_key}.js').read_bytes()
assert sha(new_bundle)==new_key and base64.urlsafe_b64encode(hashlib.sha256(new_bundle).digest()).decode().rstrip('=')==new_asset['hash']
assert new_asset['url']==f'{origin}/bundles/{new_key}.js' and new['id']!=old['id']
export=json.loads(Path('/tmp/walkthu-gauge-worker-export-final/ios/metadata.json').read_text());raw=Path('/tmp/walkthu-gauge-worker-export-final/ios')/export['fileMetadata']['ios']['bundle'];raw_body=raw.read_bytes()
notices=[lab/'camera-observations/LICENSE',root/'experiments/visual-features/vendor/JSFEAT-LICENSE',root/'experiments/visual-features/vendor/OPENCV-2.4.13.7-LICENSE',root/'experiments/visual-features/vendor/OPENCV-LK-NOTICE.txt',root/'experiments/visual-descriptor-recovery/vendor-orb/OPENCV-ORB-NOTICE.txt',lab/'camera-observations/gauge-worker/vendor-notices/REACT-NATIVE-WEBVIEW-MIT-LICENSE']
import re
prefix='\n//\n'.join('\n'.join('// '+line for line in re.split(r'\r?\n|\u2028|\u2029',n.read_text())) for n in notices)+'\n'
assert new_bundle==prefix.encode()+raw_body
assert (site/'phone-qr.png').read_bytes()==old_qr
(site/'bundles'/f'{old_key}.js').write_bytes(old_bundle)
config=json.loads((site/'vercel.json').read_text());manifest_headers={row['key'].lower():row['value'] for block in config['headers'] if block['source']=='/manifest.json' for row in block['headers']}
assert manifest_headers['expo-protocol-version']=='0' and manifest_headers['cache-control']=='no-store, max-age=0'
assert 'exps://walkthu-phone-lab.vercel.app/manifest.json' in (site/'index.html').read_text()
assert set(str(p.relative_to(site)) for p in site.rglob('*') if p.is_file())=={'manifest.json','index.html','vercel.json','phone-qr.png',f'bundles/{new_key}.js',f'bundles/{old_key}.js'}
for bundle in [site/'bundles'/f'{new_key}.js',site/'bundles'/f'{old_key}.js']:
 syntax=subprocess.run(['node','--max-old-space-size=128','--check',str(bundle)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=20)
 assert syntax.returncode==0,syntax.stdout.decode()[:500]
encoded=out/'encoded';encoded.mkdir();files=[]
for index,p in enumerate(sorted(p for p in site.rglob('*') if p.is_file())):
 b=p.read_bytes();target=encoded/f'{index}.b64';target.write_bytes(base64.b64encode(b));files.append({'file':str(p.relative_to(site)),'bytes':len(b),'sha1':hashlib.sha1(b).hexdigest(),'sha256':sha(b),'base64Path':str(target)})
result={'published':False,'sourceCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=sourceRoot,text=True).strip(),'rawExportSourceCommit':'d6f0efd6','version':'0.5.0','runtime':new['runtimeVersion'],'scope':new['extra']['scopeKey'],'experience':'exps://walkthu-phone-lab.vercel.app/manifest.json','updateId':new['id'],'oldUpdateId':old['id'],'oldResponseHeaders':old_safe_headers,'oldManifestSha256':sha(old_bytes),'oldQrSha256':sha(old_qr),'qrByteIdentical':True,'oldCompatibleBundleRetained':True,'oldBundleSha256':old_key,'bundleSha256':new_key,'rawBundleSha256':sha(raw_body),'noticePrefixBytes':len(prefix.encode()),'rawExportSuffixExact':True,'requiredNotices':[{'path':str(n.relative_to(root)),'sha256':sha(n.read_bytes())} for n in notices],'syntaxBothBundles':True,'headers':manifest_headers,'files':files,'totalBytes':sum(f['bytes'] for f in files),'limits':'Prepared static artifact only; no deployment or native launch. Public free original lab HTTP reads only; no camera/customer data.'}
(out/'review.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({k:result[k] for k in ['published','version','bundleSha256','rawBundleSha256','qrByteIdentical','oldCompatibleBundleRetained','totalBytes']}))
