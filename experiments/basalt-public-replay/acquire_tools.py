"""Authenticated Debian metadata, bounded packages and isolated safe extraction."""
import argparse,hashlib,json,lzma,os,subprocess,tarfile
from pathlib import Path
from urllib.request import urlopen
BUDGET=500_000_000
EXTRACT=2_147_483_648
BASE='https://deb.debian.org/debian/'


def sha(path):
 h=hashlib.sha256()
 with path.open('rb')as source:
  while block:=source.read(1024*1024):h.update(block)
 return h.hexdigest()


def fetch(url,target,limit,expected=None):
 if not target.exists():
  partial=target.with_suffix(target.suffix+'.partial');count=0
  try:
   with urlopen(url,timeout=45)as response,partial.open('wb')as output:
    while block:=response.read(1024*1024):
     count+=len(block)
     if count>limit:raise ValueError('Download cap exceeded')
     output.write(block)
   partial.rename(target)
  finally:
   if partial.exists():partial.unlink()
 if target.stat().st_size>limit or expected and sha(target)!=expected:raise ValueError('Size/hash failure')
 return {'url':url,'bytes':target.stat().st_size,'sha256':sha(target)}


def records(text):
 for chunk in text.split('\n\n'):
  row={};last=None
  for line in chunk.splitlines():
   if line.startswith(' ')and last:row[last]+='\n'+line
   elif ': 'in line:last,value=line.split(': ',1);row[last]=value
  if row:yield row


def extract(deb,destination):
 child=subprocess.Popen(['dpkg-deb','--fsys-tarfile',str(deb)],stdout=subprocess.PIPE)
 total=0;links=[]
 try:
  with tarfile.open(fileobj=child.stdout,mode='r|')as archive:
   for entry in archive:
    path=Path(entry.name)
    if path.is_absolute()or '..'in path.parts:raise ValueError('Unsafe member')
    target=(destination/path).resolve()
    if target!=destination and destination not in target.parents:raise ValueError('Path escape')
    if entry.isdir():target.mkdir(parents=True,exist_ok=True)
    elif entry.isreg():
     total+=entry.size
     if total>EXTRACT:raise ValueError('Extraction cap')
     target.parent.mkdir(parents=True,exist_ok=True)
     with target.open('wb')as output:
      source=archive.extractfile(entry)
      while block:=source.read(1024*1024):output.write(block)
    elif entry.issym():
     link=Path(entry.linkname)
     if link.is_absolute():raise ValueError('Absolute link')
     resolved=(target.parent/link).resolve()
     if destination not in resolved.parents:raise ValueError('Link escape')
     links.append((target,entry.linkname))
    elif entry.islnk():raise ValueError('Hardlink unsupported')
    else:raise ValueError('Special member unsupported')
  if child.wait()!=0:raise ValueError('Deb extraction failed')
  for target,link in links:
   target.parent.mkdir(parents=True,exist_ok=True)
   if not target.exists()and not target.is_symlink():target.symlink_to(link)
 except BaseException:
  child.kill();child.wait();raise
 return total


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--external',required=True);args=parser.parse_args()
 root=Path(args.external).resolve();here=Path(__file__).resolve().parent
 if here.parents[1]==root or here.parents[1]in root.parents:raise ValueError('External prefix required')
 root.mkdir(parents=True,exist_ok=True);meta=root/'debian';meta.mkdir(exist_ok=True)
 acquired=[fetch(BASE+'dists/trixie/InRelease',meta/'InRelease',1_000_000)]
 command=['sqv','--keyring','/usr/share/keyrings/debian-archive-keyring.pgp','--output',str(meta/'Release'),'--cleartext',str(meta/'InRelease')]
 with(meta/'signature.log').open('w')as output:subprocess.run(command,stdout=output,stderr=subprocess.STDOUT,check=True)
 release=(meta/'Release').read_text();entries=release.split('SHA256:\n',1)[1].split('\n\n',1)[0].splitlines()
 found=[line.split()for line in entries if line.strip().endswith('main/binary-amd64/Packages.xz')]
 if len(found)!=1:raise ValueError('Ambiguous authenticated index')
 digest,size,_=found[0];acquired.append(fetch(BASE+'dists/trixie/main/binary-amd64/Packages.xz',meta/'Packages.xz',int(size),digest))
 with lzma.open(meta/'Packages.xz','rt')as source:text=source.read(100_000_001)
 if len(text)>100_000_000:raise ValueError('Index expansion cap')
 packages={r['Package']:r for r in records(text)}
 names=['libopencv-core-dev','libopencv-imgproc-dev','libopencv-features2d-dev','libopencv-flann-dev','libopencv-imgcodecs-dev','libopengv-dev']
 names+=sorted(name for name in packages if name.startswith('libopengv')and name not in names and not name.endswith(('dbg','dbgsym')))
 selected=[];expanded=0;prefix=root/'native-prefix';prefix.mkdir(exist_ok=True)
 for name in names:
  row=packages[name];total=sum(r['bytes']for r in acquired)
  if total+int(row['Size'])>BUDGET:raise ValueError('Total tool download cap')
  path=meta/Path(row['Filename']).name;info=fetch(BASE+row['Filename'],path,int(row['Size']),row['SHA256']);acquired.append(info)
  expanded+=extract(path,prefix)
  if expanded>EXTRACT:raise ValueError('Total extraction cap')
  selected.append({key:row.get(key)for key in ['Package','Version','Source','Architecture','Filename','Size','SHA256','Depends']})
 result={'signature_verified':True,'signature_command':command,'signature_log_sha256':sha(meta/'signature.log'),'keyring_sha256':sha(Path('/usr/share/keyrings/debian-archive-keyring.pgp')),'acquisitions':acquired,'download_bytes':sum(r['bytes']for r in acquired),'extracted_regular_bytes':expanded,'packages':selected,'system_runtime_versions':subprocess.run(['dpkg-query','-W','-f=${Package} ${Version}\\n','libopencv*'],capture_output=True,text=True).stdout}
 (here/'tool-acquisition.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps({'download_bytes':result['download_bytes'],'extracted_regular_bytes':expanded,'packages':[(r['Package'],r['Version'])for r in selected]}))


if __name__=='__main__':main()
