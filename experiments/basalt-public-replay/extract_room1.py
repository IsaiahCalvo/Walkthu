"""No new transfer: skip only two unused author DSO aliases; never create links."""
import hashlib,json,shutil,tarfile
from pathlib import Path


def digest(path,method='sha256'):
 h=hashlib.new(method)
 with path.open('rb')as source:
  while block:=source.read(1024*1024):h.update(block)
 return h.hexdigest()


def main():
 here=Path(__file__).resolve().parent;root=Path('/workspace/scratch/basalt-public-replay-external');archivepath=root/'dataset-room1_512_16.tar';cap=6_442_450_944
 frozen=json.loads((here/'runtime-freeze.json').read_text())
 if any(digest(Path(p))!=h for p,h in frozen['files_sha256'].items()):raise ValueError('Original runtime changed')
 if archivepath.stat().st_size!=1_707_110_400 or digest(archivepath,'md5')!='51d2b8d93ee4ada47ec0b2d10115dcf8':raise ValueError('Publisher size/MD5 failure')
 if shutil.disk_usage(root).free<cap+1_073_741_824:raise ValueError('Extraction/reserve disk cap')
 destination=root/'room1-extracted'
 if destination.exists():raise ValueError('Refuse mixed extraction')
 temporary=root/'room1-extract-safe-partial';temporary.mkdir(exist_ok=False)
 allowed={'dataset-room1_512_16/dso/cam0/images':'../../mav0/cam0/data','dataset-room1_512_16/dso/cam1/images':'../../mav0/cam1/data'};skipped=[];total=0;members=0;seen=set();notices=[]
 try:
  with tarfile.open(archivepath,'r:')as archive:
   for entry in archive:
    members+=1;path=Path(entry.name)
    if members>100000 or path.is_absolute()or '..'in path.parts or entry.name in seen:raise ValueError('Unsafe/duplicate archive name/count')
    seen.add(entry.name);out=(temporary/path).resolve()
    if temporary not in out.parents and out!=temporary:raise ValueError('Path escape')
    if entry.isdir():out.mkdir(parents=True,exist_ok=True)
    elif entry.isreg():
     total+=entry.size
     if total>cap or entry.size>256_000_000:raise ValueError('Extraction byte cap')
     out.parent.mkdir(parents=True,exist_ok=True)
     with out.open('wb')as output:
      source=archive.extractfile(entry)
      while block:=source.read(1024*1024):output.write(block)
     if any(word in path.name.lower()for word in ['license','readme','copying']):notices.append({'name':str(path),'bytes':entry.size,'sha256':digest(out)})
    elif entry.issym()and allowed.get(entry.name)==entry.linkname:skipped.append({'name':entry.name,'target':entry.linkname,'created':False})
    else:raise ValueError('Unexpected link/device/special member')
  if len(skipped)!=2:raise ValueError('Expected exactly two unused author aliases')
  data=temporary/'dataset-room1_512_16';required=['mav0/cam0/data.csv','mav0/cam1/data.csv','mav0/imu0/data.csv']
  for name in required:
   if not(data/name).is_file()or(data/name).is_symlink():raise ValueError('Missing regular source index')
  if not any((data/'mav0'/name/'data.csv').is_file()for name in ['state_groundtruth_estimate0','gt','mocap0']):raise ValueError('Missing author reference file')
  temporary.rename(destination)
 except BaseException:
  shutil.rmtree(temporary,ignore_errors=True);raise
 state=json.loads((root/'sensor-transfer.json').read_text())
 result={'url':state['url'],'publisher_bytes':1_707_110_400,'publisher_md5':'51d2b8d93ee4ada47ec0b2d10115dcf8','observed_sha256':digest(archivepath),'download_state':state,'extracted_regular_bytes':total,'archive_members':members,'notices':notices,'skipped_unused_symlinks':skipped,'all_other_links_rejected':True,'dataset_root':str(destination/'dataset-room1_512_16'),'license':'Primary TUM-VI author CC-BY-4.0 data grant; internal notice review pending','license_review_passed':False,'runtime_freeze_sha256':digest(here/'runtime-freeze.json'),'extraction_variant_sha256':digest(here/'extraction-variant.md'),'no_additional_network_transfer':True}
 (here/'dataset-acquisition.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))


if __name__=='__main__':main()
