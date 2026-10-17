import concurrent.futures,hashlib,json,time,urllib.request,urllib.parse
from pathlib import Path
root=Path('/tmp/walkthu-phone-worker050-http'); started=time.monotonic()
review_path=Path('/tmp/walkthu-phone-worker050-review/review.json'); review=json.loads(review_path.read_text())
assert hashlib.sha256(review_path.read_bytes()).hexdigest()=='249fbb06e027b5a89d5f24de767224b0a048114418aae525467a02efbd2f91c9'
origin='https://walkthu-phone-lab.vercel.app'
class LocalRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,req,fp,code,msg,headers,newurl):
  target=urllib.parse.urljoin(req.full_url,newurl)
  if urllib.parse.urlparse(target).netloc!='walkthu-phone-lab.vercel.app':raise ValueError('foreign-public-redirect')
  return super().redirect_request(req,fp,code,msg,headers,target)
def check(f):
 url=origin+('/' if f['file']=='index.html' else '/'+f['file'])
 req=urllib.request.Request(url+'?walkthuRelease='+review['updateId'],headers={'Accept':'application/expo+json' if f['file']=='manifest.json' else '*/*','expo-platform':'ios','expo-runtime-version':'exposdk:57.0.0','Cache-Control':'no-cache'})
 opener=urllib.request.build_opener(LocalRedirect())
 with opener.open(req,timeout=20) as response:
  status=response.status;headers={k.lower():v for k,v in response.headers.items()};body=response.read(f['bytes']+1)
 (root/(f['sha256']+'.received')).write_bytes(body)
 digest=hashlib.sha256(body).hexdigest();passed=status==200 and len(body)==f['bytes'] and digest==f['sha256']
 row={'file':f['file'],'url':url,'status':status,'bytes':len(body),'expectedBytes':f['bytes'],'sha256':digest,'expectedSha256':f['sha256'],'headers':{k:headers.get(k) for k in ['content-type','cache-control','expo-protocol-version','expo-sfv-version']},'pass':passed}
 if f['file']=='manifest.json':
  m=json.loads(body)
  row['runtime']=m['runtimeVersion'];row['updateId']=m['id'];row['scope']=m['extra']['scopeKey']
  row['pass']=passed and m['runtimeVersion']==review['runtime'] and m['id']==review['updateId'] and m['extra']['scopeKey']==review['scope'] and headers.get('expo-protocol-version')=='0' and headers.get('expo-sfv-version')=='0' and headers.get('content-type','').startswith('application/expo+json') and 'no-store' in headers.get('cache-control','')
 if f['file'].endswith('.js'):row['pass']=passed and 'javascript' in headers.get('content-type','')
 return row
files=[f for f in review['files'] if f['file']!='vercel.json']
with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:results=list(pool.map(check,files))
proof={'schema':'walkthu-public-worker050-http/v1','deploymentId':'dpl_DVMiWSb4iJGyJwKvqmV5JRwWzxG3','origin':origin,'reviewSha256':hashlib.sha256(review_path.read_bytes()).hexdigest(),'servedFileCount':len(results),'closedDeploymentFiles':7,'results':results,'elapsedSeconds':time.monotonic()-started,'pass':all(r['pass'] for r in results),'limits':['Public hosting bytes/headers only; no Expo Go native launch, camera operation, device speed or tracking accuracy qualification.','Dedicated Hobby phone lab only; no production Walkthu merge, source/customer document/recording upload or inbox changes.']}
(root/'http-proof.json').write_text(json.dumps(proof,indent=2)+'\n');print(json.dumps(proof,indent=2));assert proof['pass']
