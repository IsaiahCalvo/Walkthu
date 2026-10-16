#!/usr/bin/env python3
"""B1: authorized exact tools only; no extraction or program execution."""
import datetime,hashlib,json,os,pathlib,signal,time,urllib.request,uuid
MODULE=pathlib.Path('/workspace/scratch/indoor-android-capture/apps/mobile/modules/walkthu-indoor-capture/stage-b')
BASE=pathlib.Path('/workspace/scratch/walkthu-android-stage-b');run=BASE/'acquisition'/str(uuid.uuid4());run.mkdir(parents=True)
started=time.monotonic();deadline=started+240
receipt={'state':'pending','stage':'B1-download-only','started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'execution_cap_s':240,'network_cap_bytes':536870912,'compressed_disk_cap_bytes':1073741824,'downloaded_body_bytes':0,'artifacts':[],'subprocesses_spawned':0,'extraction':False,'compiler_executed':False}
ALLOWED={'github.com','release-assets.githubusercontent.com','objects.githubusercontent.com','dl.google.com'}
class Redirects(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,request,fp,code,msg,headers,newurl):
  import urllib.parse
  target=urllib.parse.urlparse(newurl)
  if target.scheme!='https' or target.hostname not in ALLOWED or target.port not in [None,443]:raise RuntimeError('redirect allowlist')
  receipt['redirect_count']=receipt.get('redirect_count',0)+1
  if receipt['redirect_count']>8:raise RuntimeError('redirect cap')
  return super().redirect_request(request,fp,code,msg,headers,newurl)
opener=urllib.request.build_opener(Redirects)
def left():
 value=deadline-time.monotonic()
 if value<=0:raise TimeoutError('B1 acquisition deadline')
 return value
def save():
 p=run/'receipt.tmp';p.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(p,run/'receipt.json')
def stop(signum,frame):raise InterruptedError(f'signal{signum}')
signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop);save()
try:
 metadata_path=MODULE/'tool-artifacts.json';raw=metadata_path.read_bytes();receipt['metadata_sha256']=hashlib.sha256(raw).hexdigest();metadata=json.loads(raw)
 if metadata['fixed_tool_archive_bytes']!=457359786 or len(metadata['tools'])!=4:raise RuntimeError('metadata totals')
 cache=BASE/'archives';cache.mkdir(exist_ok=True)
 if os.statvfs(BASE).f_bavail*os.statvfs(BASE).f_frsize<8589934592:raise RuntimeError('8GiB reserve')
 for entry in metadata['tools']:
  left();target=cache/entry['name'];artifact={'name':entry['name'],'canonical_url':entry['url'],'declared_bytes':entry['bytes'],'state':'pending'};receipt['artifacts'].append(artifact);save();before=time.monotonic()
  if '/' in entry['name'] or not entry['url'].startswith('https://'):raise RuntimeError('path')
  fresh=not target.exists()
  if fresh:
   partial=run/(entry['name']+'.partial');count=0
   with opener.open(entry['url'],timeout=min(20,left())) as response,partial.open('xb') as sink:
    while True:
     left();chunk=response.read(262144)
     if not chunk:break
     count+=len(chunk);receipt['downloaded_body_bytes']+=len(chunk)
     if count>entry['bytes'] or receipt['downloaded_body_bytes']>536870912:raise RuntimeError('network/body cap')
     sink.write(chunk)
   target=partial
  size=0;sha256=hashlib.sha256();sha1=hashlib.sha1()
  with target.open('rb') as source:
   while True:
    left();chunk=source.read(262144)
    if not chunk:break
    size+=len(chunk);sha256.update(chunk);sha1.update(chunk)
  if size!=entry['bytes']:raise RuntimeError('length')
  if entry.get('publisher_sha256') and sha256.hexdigest()!=entry['publisher_sha256']:raise RuntimeError('SHA256')
  if entry.get('publisher_sha1') and sha1.hexdigest()!=entry['publisher_sha1']:raise RuntimeError('SHA1')
  final=cache/entry['name']
  if fresh:os.replace(target,final)
  artifact.update(state='verified',path=str(final),bytes=size,observed_sha256=sha256.hexdigest(),publisher_sha256=entry.get('publisher_sha256'),publisher_sha1=entry.get('publisher_sha1'),elapsed_s=time.monotonic()-before,reused=not fresh)
  disk=sum(p.stat().st_size for p in BASE.rglob('*') if p.is_file())
  if disk>1073741824:raise RuntimeError('compressed disk cap')
  save()
 receipt.update(state='passed',exit_code=0)
except BaseException as error:
 receipt.update(state='failed',exit_code=124 if isinstance(error,TimeoutError) else 130 if isinstance(error,InterruptedError) else 1,error_class=type(error).__name__,error=str(error))
finally:
 receipt['elapsed_s']=time.monotonic()-started;receipt['finished_utc']=datetime.datetime.now(datetime.timezone.utc).isoformat()
 receipt['external_disk_bytes']=sum(p.stat().st_size for p in BASE.rglob('*') if p.is_file())
 if receipt['elapsed_s']>240 or receipt['external_disk_bytes']>1073741824:receipt.update(state='failed',exit_code=124 if receipt['elapsed_s']>240 else 1)
 save()
print(run/'receipt.json')
raise SystemExit(receipt['exit_code'])
