"""One bounded author archive, hash audit, safe extraction; never print sensor rows."""
import argparse,hashlib,json,os,shutil,tarfile,time
from pathlib import Path
from urllib.request import Request,urlopen
URL='https://cdn2.vision.in.tum.de/tumvi/exported/euroc/512_16/dataset-room1_512_16.tar'
EXPECTED=1_707_110_400
MD5='51d2b8d93ee4ada47ec0b2d10115dcf8'
LIMIT=2_000_000_000
EXPAND=6_442_450_944


def digest(path,method='sha256'):
 h=hashlib.new(method)
 with path.open('rb')as source:
  while block:=source.read(1024*1024):h.update(block)
 return h.hexdigest()


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args();root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 repository=here.parents[1]
 if repository==root or repository in root.parents:raise ValueError('External prefix required')
 freeze=json.loads((here/'runtime-freeze.json').read_text())
 for path,sha in freeze['files_sha256'].items():
  if digest(Path(path))!=sha:raise ValueError('Runtime freeze changed before acquisition')
 root.mkdir(parents=True,exist_ok=True);target=root/'dataset-room1_512_16.tar';statefile=root/'sensor-transfer.json';state=json.loads(statefile.read_text())if statefile.exists()else {'received_bytes':0,'url':URL,'attempts':0}
 if shutil.disk_usage(root).free<EXPAND+LIMIT+1_073_741_824:raise ValueError('Insufficient archive/extraction/reserve disk')
 if not target.exists():
  partial=target.with_suffix('.tar.partial');offset=partial.stat().st_size if partial.exists()else 0
  if state['received_bytes']>=LIMIT:raise ValueError('Network budget exhausted')
  request=Request(URL,headers={'Range':f'bytes={offset}-'}if offset else {})
  state['attempts']+=1;start=time.monotonic()
  try:
   with urlopen(request,timeout=45)as response:
    if offset and(response.status!=206 or not response.headers.get('Content-Range','').startswith(f'bytes {offset}-')):raise ValueError('Unsafe/non-resumable response')
    with partial.open('ab'if offset else 'wb')as output:
     while block:=response.read(1024*1024):
      state['received_bytes']+=len(block)
      if state['received_bytes']>LIMIT or output.tell()+len(block)>EXPECTED:raise ValueError('Sensor byte cap exceeded')
      output.write(block)
   if partial.stat().st_size!=EXPECTED:raise ValueError('Incomplete author archive')
   partial.rename(target)
  finally:
   state['last_attempt_wall_s']=time.monotonic()-start;statefile.write_text(json.dumps(state,indent=2)+'\n')
 if target.stat().st_size!=EXPECTED or digest(target,'md5')!=MD5:raise ValueError('Author size/MD5 mismatch')
 archive_hash=digest(target);destination=root/'room1-extracted';total=0;members=0;notices=[]
 if destination.exists():raise ValueError('Refuse to mix existing extraction; retain completed acquisition manifest instead')
 temporary=root/'room1-extract-partial';temporary.mkdir(exist_ok=False)
 try:
  with tarfile.open(target,'r:')as archive:
   for entry in archive:
    members+=1;path=Path(entry.name)
    if members>100000 or path.is_absolute()or '..'in path.parts:raise ValueError('Unsafe archive name/count')
    out=(temporary/path).resolve()
    if temporary not in out.parents and out!=temporary:raise ValueError('Path escape')
    if entry.isdir():out.mkdir(parents=True,exist_ok=True)
    elif entry.isreg():
     total+=entry.size
     if total>EXPAND or entry.size>256_000_000:raise ValueError('Extraction byte cap')
     out.parent.mkdir(parents=True,exist_ok=True)
     with out.open('wb')as output:
      source=archive.extractfile(entry)
      while block:=source.read(1024*1024):output.write(block)
     if any(word in path.name.lower()for word in ['license','readme','copying']):notices.append({'name':str(path),'bytes':entry.size,'sha256':digest(out)})
    else:raise ValueError('Links/devices/special members rejected')
  temporary.rename(destination)
 except BaseException:
  shutil.rmtree(temporary,ignore_errors=True);raise
 dataset_roots=[p.parent for p in destination.rglob('mav0')if p.is_dir()]
 if len(dataset_roots)!=1:raise ValueError('Ambiguous dataset root')
 result={'url':URL,'publisher_bytes':EXPECTED,'publisher_md5':MD5,'observed_sha256':archive_hash,'download_state':state,'extracted_regular_bytes':total,'archive_members':members,'notices':notices,'dataset_root':str(dataset_roots[0]),'license':'CC-BY-4.0 author primary dataset grant; internal notices require review before replay','runtime_freeze_sha256':digest(here/'runtime-freeze.json'),'candidate_ground_truth_access':False}
 (here/'dataset-acquisition.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))


if __name__=='__main__':main()
