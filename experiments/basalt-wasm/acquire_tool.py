"""Acquire one pinned official WASI SDK tool archive under the frozen byte limits."""
from pathlib import Path, PurePosixPath
from urllib.request import urlopen, Request
import argparse, hashlib, json, posixpath, tarfile, time

NAME='wasi-sdk-27.0-x86_64-linux.tar.gz'
SIZE=124790235
SHA='b7d4d944c88503e4f21d84af07ac293e3440b1b6210bfd7fe78e0afd92c23bc2'
URL='https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-27/'+NAME

def main():
 p=argparse.ArgumentParser();p.add_argument('--external',required=True);args=p.parse_args();root=Path(args.external).resolve();repo=Path(__file__).resolve().parents[2]
 if root==repo or repo in root.parents:raise ValueError('Tools stay outside Git')
 root.mkdir(parents=True,exist_ok=True);archive=root/NAME;start=time.monotonic();result={'url':URL,'expected_bytes':SIZE,'publisher_metadata_sha256':SHA,'download_budget_bytes':500*1024*1024,'extract_budget_bytes':2*1024**3,'entry_limit':50000}
 try:
  if not archive.exists():
   count=0;h=hashlib.sha256()
   with urlopen(Request(URL,headers={'User-Agent':'Walkthu-free-bounded-WASM-build'}),timeout=20) as response,archive.open('xb') as target:
    while True:
     if time.monotonic()-start>120:raise TimeoutError('120s download ceiling')
     block=response.read(min(256*1024,SIZE-count+1))
     if not block:break
     count+=len(block)
     if count>SIZE:raise ValueError('Declared archive byte cap')
     target.write(block);h.update(block)
   digest=h.hexdigest()
  else:
   count=archive.stat().st_size
   if count>SIZE:raise ValueError('Cached archive size')
   digest=hashlib.sha256(archive.read_bytes()).hexdigest()
  result.update(actual_bytes=count,observed_sha256=digest)
  if count!=SIZE or digest!=SHA:raise ValueError('Publisher metadata archive size/hash mismatch')
  with tarfile.open(archive,'r:gz') as tar:
   members=tar.getmembers();total=0
   if len(members)>50000:raise ValueError('Entry count cap')
   names=set()
   for m in members:
    name=PurePosixPath(m.name)
    if name.is_absolute() or '..' in name.parts or m.name in names:raise ValueError('Unsafe or duplicate archive path')
    names.add(m.name)
    if not (m.isfile() or m.isdir() or m.issym() or m.islnk()):raise ValueError('Non-file/directory/link member')
    if m.isfile():total+=m.size
    if total>2*1024**3:raise ValueError('Expanded byte cap')
    if m.issym() or m.islnk():
     if PurePosixPath(m.linkname).is_absolute():raise ValueError('Absolute archive link')
     target=posixpath.normpath(posixpath.join(posixpath.dirname(m.name),m.linkname) if m.issym() else m.linkname)
     if target=='..' or target.startswith('../'):raise ValueError('Escaping archive link')
   destination=root/'toolchain';destination.mkdir(exist_ok=True)
   tar.extractall(destination,members=members,filter='data')
   result.update(entries=len(members),expanded_regular_bytes=total,extracted_directory=str(destination))
  result['state']='ready'
 except Exception as e:
  result.update(state='failed',error=type(e).__name__+': '+str(e))
 finally:
  result['duration_s']=time.monotonic()-start
  (root/'acquisition.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
 return 0 if result['state']=='ready' else 1
if __name__=='__main__':raise SystemExit(main())
