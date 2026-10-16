#!/usr/bin/env python3
"""Authorized A1: artifact identity only. Never imports/executes any JAR."""
import datetime,hashlib,json,os,pathlib,signal,time,urllib.request,uuid
ROOT=pathlib.Path('/workspace/scratch/indoor-android-capture');MODULE=ROOT/'apps/mobile/modules/walkthu-indoor-capture'
BASE=pathlib.Path('/workspace/scratch/walkthu-android-kotlin-tools');output=BASE/'acquisition'/str(uuid.uuid4());output.mkdir(parents=True)
started=time.monotonic();deadline=started+120
receipt={'state':'pending','stage':'A1-download-identity-only','started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'acquisition_cap_s':120,'network_cap_bytes':104857600,'disk_cap_bytes':268435456,'network_bytes':0,'artifacts':[],'subprocesses_spawned':0,'jvm_or_jar_execution':False,'extraction':False}
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None
opener=urllib.request.build_opener(NoRedirect)
def save():
 temporary=output/'receipt.tmp';temporary.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(temporary,output/'receipt.json')
def left():
 remaining=deadline-time.monotonic()
 if remaining<=0:raise TimeoutError('acquisition deadline')
 return remaining
def digest(path):
 sha1=hashlib.sha1();sha256=hashlib.sha256();size=0
 with path.open('rb') as source:
  while True:
   left();data=source.read(65536)
   if not data:break
   size+=len(data);sha1.update(data);sha256.update(data)
 return size,sha1.hexdigest(),sha256.hexdigest()
def usage():
 size=sum(p.stat().st_size for p in BASE.rglob('*') if p.is_file())
 if size>268435456:raise RuntimeError('external disk cap')
 return size
def interrupt(signum,frame):raise InterruptedError(f'signal{signum}')
signal.signal(signal.SIGTERM,interrupt);signal.signal(signal.SIGINT,interrupt)
save()
try:
 manifest_path=MODULE/'toolchain-candidate.json';raw=manifest_path.read_bytes();receipt['metadata_sha256']=hashlib.sha256(raw).hexdigest();manifest=json.loads(raw)
 if manifest['total_declared_bytes']!=64199567 or len(manifest['jars'])!=8:raise RuntimeError('unexpected metadata identity')
 cache=BASE/'jars';cache.mkdir(exist_ok=True)
 receipt['free_bytes_before']=os.statvfs(BASE).f_bavail*os.statvfs(BASE).f_frsize
 if receipt['free_bytes_before']<1073741824:raise RuntimeError('disk reserve')
 for info in manifest['jars']:
  left();name=info['url'].rsplit('/',1)[1]
  if '/' in name or not name.endswith('.jar'):raise RuntimeError('filename')
  artifact={'name':name,'url':info['url'],'declared_bytes':info['bytes'],'state':'pending'};receipt['artifacts'].append(artifact);save()
  target=cache/name;fresh=False
  if not target.exists():
   partial=output/(name+'.partial');count=0;before=time.monotonic()
   with opener.open(info['url'],timeout=min(15,left())) as response,partial.open('xb') as sink:
    while True:
     left();chunk=response.read(65536)
     if not chunk:break
     count+=len(chunk);receipt['network_bytes']+=len(chunk)
     if count>info['bytes'] or receipt['network_bytes']>104857600:raise RuntimeError('download cap')
     sink.write(chunk)
   artifact['download_elapsed_s']=time.monotonic()-before
   target=partial;fresh=True
  size,actual1,actual256=digest(target)
  if size!=info['bytes']:raise RuntimeError('length mismatch')
  if info.get('published_sha256') and info['published_sha256']!=actual256:raise RuntimeError('publisher SHA256 mismatch')
  if info.get('published_sha1') and info['published_sha1']!=actual1:raise RuntimeError('publisher SHA1 mismatch')
  if not info.get('published_sha256') and not info.get('published_sha1'):raise RuntimeError('missing publisher identity')
  final=cache/name
  if fresh:os.replace(target,final)
  artifact.update(state='verified',bytes=size,observed_sha256=actual256,published_sha256=info.get('published_sha256'),published_sha1=info.get('published_sha1'),path=str(final),reused=not fresh)
  usage();save()
 receipt.update(state='passed',exit_code=0,declared_total_bytes=manifest['total_declared_bytes'])
except BaseException as error:
 receipt.update(state='failed',exit_code=124 if isinstance(error,TimeoutError) else 130 if isinstance(error,InterruptedError) else 1,error_class=type(error).__name__,error=str(error))
finally:
 receipt['elapsed_s']=time.monotonic()-started
 receipt['external_disk_bytes']=sum(p.stat().st_size for p in BASE.rglob('*') if p.is_file())
 if receipt['elapsed_s']>120 or receipt['external_disk_bytes']>268435456:receipt.update(state='failed',exit_code=124 if receipt['elapsed_s']>120 else 1)
 receipt['finished_utc']=datetime.datetime.now(datetime.timezone.utc).isoformat();save()
print(output/'receipt.json')
raise SystemExit(receipt['exit_code'])
