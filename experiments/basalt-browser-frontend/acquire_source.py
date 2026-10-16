"""MIT bounded selected primary Debian source acquisition; no compiler/packages/data."""
import argparse,hashlib,json,time,urllib.error,urllib.parse,urllib.request
from pathlib import Path
HERE=Path(__file__).resolve().parent
POLICY=HERE/'source-acquisition.json'
ROOT=Path('/workspace/scratch/basalt-browser-frontend-external')
def sha(data):return hashlib.sha256(data).hexdigest()
def fetch(paths):
 policy=json.loads(POLICY.read_text());folder=ROOT/'opencv-4.10.0+dfsg-5';folder.mkdir(parents=True,exist_ok=True);receipt=ROOT/'source-acquisition-receipt.json'
 state=json.loads(receipt.read_text())if receipt.exists()else {'status':'pending','policy_sha256':sha(POLICY.read_bytes()),'transferred_bytes':0,'requests':[],'files':{}}
 if state['policy_sha256']!=sha(POLICY.read_bytes()):raise ValueError('Acquisition policy changed')
 def save():receipt.write_text(json.dumps(state,indent=2)+'\n')
 for name in paths:
  if name.startswith('/')or any(part in ['', '.', '..']for part in name.split('/')):raise ValueError('Unsafe selected source path')
  if name in state['files']:
   if sha((folder/name).read_bytes())!=state['files'][name]['sha256']:raise ValueError('Cached source changed')
   continue
  url=policy['primary_base_url']+urllib.parse.quote(name,safe='/');record={'path':name,'url':url,'status':'pending'};state['requests'].append(record);save()
  try:
   limit=min(policy['per_request_cap_bytes'],policy['transfer_cap_bytes']-state['transferred_bytes'])
   if limit<=0:raise ValueError('Source transfer budget exhausted')
   request=urllib.request.Request(url,headers={'User-Agent':'Walkthu-OSS-source-audit/1.0'})
   try:response=urllib.request.urlopen(request,timeout=policy['per_request_timeout_s'])
   except urllib.error.HTTPError as error:response=error
   with response:
    final=response.geturl();record.update(http_status=response.status,final_url=final,content_type=response.headers.get('Content-Type'))
    if urllib.parse.urlparse(final).hostname!='sources.debian.org':raise ValueError('Unexpected source redirect host')
    length=response.headers.get('Content-Length')
    if length and int(length)>limit:raise ValueError('Content length exceeds source transfer limit')
    data=response.read(limit);state['transferred_bytes']+=len(data);record.update(bytes=len(data),sha256=sha(data))
    if len(data)==limit:raise ValueError('Selected source reached hard transfer cap; conservative rejection')
    if response.status!=200:raise ValueError('Primary source HTTP status '+str(response.status))
    if b'<html'in data[:1000].lower()or b'<!doctype html'in data[:1000].lower():raise ValueError('HTML challenge is not primary source')
    used=sum(p.stat().st_size for p in folder.rglob('*')if p.is_file())
    if used+len(data)>policy['source_cap_bytes']:raise ValueError('Extracted selected source cap')
    target=folder/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data);state['files'][name]={'url':url,'sha256':sha(data),'bytes':len(data)};record['status']='saved'
  except Exception as error:record.update(status='failed',error=str(error));state['status']='failed';save();raise
  save()
 state['status']='selected-files-acquired';save();return {'files':len(state['files']),'transferred_bytes':state['transferred_bytes'],'receipt_sha256':sha(receipt.read_bytes())}
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('files',nargs='*');args=parser.parse_args();print(json.dumps(fetch(args.files or json.loads(POLICY.read_text())['initial_files'])))
