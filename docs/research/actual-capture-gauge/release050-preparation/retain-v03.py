import json,hashlib,base64,urllib.request
from pathlib import Path
from urllib.parse import urlparse
out=Path('/tmp/walkthu-phone-release050-review');site=Path('/tmp/walkthu-actual-capture-gauge/experiments/iphone-motion-check/phone-site')
original=(out/'review.json').read_bytes();(out/'review-six-initial.json').write_bytes(original)
known='9cc16a21ed458906bb2d692d18589db258e909e5b38ba80cbfd564337f5efe0f';url=f'https://walkthu-phone-lab.vercel.app/bundles/{known}.js'
with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Walkthu-free-release-audit/0.5'}),timeout=20) as response:
 assert response.status==200 and urlparse(response.geturl()).netloc=='walkthu-phone-lab.vercel.app'
 body=response.read(2*1024**2+1)
assert len(body)<=2*1024**2 and hashlib.sha256(body).hexdigest()==known
assert hashlib.sha1(body).hexdigest()=='2f7d10977a13056f5fcc4fff2ddfb970601edb24'
target=site/'bundles'/f'{known}.js';assert not target.exists();target.write_bytes(body)
encoded=out/'encoded/v03.b64';encoded.write_bytes(base64.b64encode(body))
result=json.loads(original);result['previouslyRetainedV03AlsoRetained']=True
result['retainedV03Source']='closed verified URL in docs/research/phone-camera-release/http-verification.json; no site crawl'
result['files'].append({'file':f'bundles/{known}.js','bytes':len(body),'sha1':hashlib.sha1(body).hexdigest(),'sha256':known,'base64Path':str(encoded)})
result['files']=sorted(result['files'],key=lambda x:x['file']);result['totalBytes']=sum(x['bytes'] for x in result['files'])
assert set(str(p.relative_to(site)) for p in site.rglob('*') if p.is_file())=={r['file'] for r in result['files']}
for r in result['files']:
 b=(site/r['file']).read_bytes();assert len(b)==r['bytes'] and hashlib.sha256(b).hexdigest()==r['sha256']
 assert base64.b64decode(Path(r['base64Path']).read_bytes(),validate=True)==b
(out/'review.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({'files':len(result['files']),'bytes':result['totalBytes'],'currentV04Retained':result['oldCompatibleBundleRetained'],'previousV03Retained':True,'qrByteIdentical':result['qrByteIdentical'],'published':False}))
