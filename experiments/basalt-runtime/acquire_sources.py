"""Bounded anonymous primary source archives; no backend/data executed here."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import urllib.request

SOURCES={
 'eigen':('https://gitlab.com/libeigen/eigen/-/archive/5.0.1/eigen-5.0.1.tar.gz','eigen-5.0.1'),
 'sophus':('https://codeload.github.com/strasdat/Sophus/tar.gz/refs/tags/1.24.6','Sophus-1.24.6'),
 'gtest':('https://codeload.github.com/google/googletest/tar.gz/refs/tags/v1.15.2','googletest-1.15.2'),
}


def digest(path):
 h=hashlib.sha256()
 with path.open('rb')as stream:
  for block in iter(lambda:stream.read(1024**2),b''):h.update(block)
 return h.hexdigest()


def verify_extraction(archive,destination,root):
 with tarfile.open(archive)as tar:
  for member in tar:
   path=PurePosixPath(member.name)
   if path.is_absolute()or '..'in path.parts or not path.parts or path.parts[0]!=root:
    raise ValueError('Unsafe verification path')
   target=destination/member.name
   if member.isdir():
    if not target.is_dir()or target.is_symlink():raise ValueError('Directory changed')
   elif member.isfile():
    if target.is_symlink()or not target.is_file()or target.stat().st_size!=member.size:raise ValueError('Source changed')
    with tar.extractfile(member)as src:
     expected=hashlib.file_digest(src,'sha256').hexdigest()
    if digest(target)!=expected:raise ValueError('Source changed')
   else:raise ValueError('Unsupported archive entry')


def extract(archive,destination,root):
 if destination.exists():raise ValueError('Refuse existing extraction')
 total=0
 try:
  with tarfile.open(archive)as tar:
   members=tar.getmembers()
   if len(members)>50000:raise ValueError('Member budget')
   for member in members:
    path=PurePosixPath(member.name)
    if path.is_absolute()or'..'in path.parts or not path.parts or path.parts[0]!=root:raise ValueError('Unsafe path')
    if not(member.isdir()or member.isfile()):raise ValueError('Unsupported link/device')
    total+=member.size
    if member.size>50_000_000 or total>150_000_000:raise ValueError('Extraction budget')
   destination.mkdir(parents=True)
   for member in members:
    path=destination/member.name
    if member.isdir():path.mkdir(parents=True,exist_ok=True)
    else:
     path.parent.mkdir(parents=True,exist_ok=True)
     with tar.extractfile(member)as src,path.open('wb')as dst:shutil.copyfileobj(src,dst)
  return {'members':len(members),'bytes':total}
 except BaseException:
  if destination.exists():shutil.rmtree(destination)
  raise


def main():
 parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--headless',action='store_true');args=parser.parse_args()
 cache=Path(args.cache).resolve();repo=Path(__file__).resolve().parents[2]
 if cache==repo or repo in cache.parents:raise ValueError('External cache required')
 cache.mkdir(parents=True,exist_ok=True);manifest={};total=0
 metadata=json.loads((Path(__file__).parent/'source-pins.json').read_text())
 pins=dict(metadata['dependencies']);sources=dict(SOURCES)
 if args.headless:
  pins.update(metadata['headless_dependencies'])
  sources.update({name:(p['url'],p['root'])for name,p in metadata['headless_dependencies'].items()})
 for name,(url,root)in sources.items():
  archive=cache/(name+'.tar.gz')
  if not archive.exists():
   partial=archive.with_suffix('.partial')
   try:
    with urllib.request.urlopen(url,timeout=30)as response,partial.open('wb')as output:
     count=0
     for block in iter(lambda:response.read(1024**2),b''):
      count+=len(block)
      if count>25_000_000:raise ValueError('Source download cap')
      output.write(block)
    partial.replace(archive)
   finally:partial.unlink(missing_ok=True)
  total+=archive.stat().st_size
  if total>75_000_000:raise ValueError('Aggregate source budget')
  if digest(archive)!=pins[name]['observed_sha256']:raise ValueError('Pinned archive changed')
  destination=cache/(name+'-extracted')
  details=extract(archive,destination,root)if not destination.exists()else None
  verify_extraction(archive,destination,root)
  manifest[name]={'url':url,'root':root,'archive_bytes':archive.stat().st_size,'observed_sha256':digest(archive),'new_extraction':details}
 (cache/'observed-sources.json').write_text(json.dumps(manifest,indent=2)+'\n');print(json.dumps(manifest,indent=2))


if __name__=='__main__':main()
