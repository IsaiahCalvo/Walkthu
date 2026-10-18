"""Deferred admitted H9 exact sparse source-donor forecast. No population/runtime."""
import argparse,json,os,stat,subprocess,importlib.util,hashlib,time
from pathlib import Path
M=1024**2
spec=importlib.util.spec_from_file_location('h9_donor',Path(__file__).with_name('source-donor.py'));donor=importlib.util.module_from_spec(spec);spec.loader.exec_module(donor)
def digest(p):
 with Path(p).open('rb')as f:return hashlib.file_digest(f,'sha256').hexdigest()
def rounded(n,unit):return((n+unit-1)//unit)*unit
def git(repo,*args):return subprocess.check_output(['git','-c','core.preloadIndex=false','-c','core.packedGitWindowSize=1m','-c','core.packedGitLimit=4m',*args],cwd=repo,timeout=15)
def tree(repo,commit,paths):
 rows={}
 for item in git(repo,'ls-tree','-r','-l','-z',commit,'--',*paths).split(b'\0'):
  if not item:continue
  fields,name=item.split(b'\t',1);mode,kind,blob,size=fields.decode().split();assert kind=='blob'and mode in['100644','100755'],'ordinary tracked selected source required';rows[name.decode()]={'mode':mode,'kind':kind,'blob':blob,'size':int(size)}
 return rows
def main():
 p=argparse.ArgumentParser();p.add_argument('--repo',required=True);p.add_argument('--commit',required=True);p.add_argument('--closure',required=True);p.add_argument('--output',required=True);a=p.parse_args();start=time.monotonic();repo=Path(a.repo).resolve();H=Path(__file__).resolve().parent;out=Path(a.output);assert not out.exists()and out.parent.resolve().is_relative_to(Path('/dev/shm'))
 closure=json.loads(Path(a.closure).read_text());assert closure['closureReviewed']is True and closure['reviewedCommit']==a.commit=='2a70fb373b505cd7fd9a632fdac3f9e7bf51c04a'
 browser=Path('/tmp/walkthu-browser-gauge-actual-viewer-v8');assert git(browser,'rev-parse','HEAD').decode().strip()=='7da899b8fde236956e40f8df10411c81788d4a15'
 manifest=Path('/dev/shm/walkthu-h8-preparation-20261018-a/dependencies/dependencies.json');assert digest(manifest)=='f4b2cd93d3e28825bb8419bc61f02e14ec6eff408b3cf54f9cb6fe64dd412ace'
 paths=closure['paths'];intended=tree(repo,a.commit,paths);actual_donor=tree(browser,'HEAD',paths);donors=[{'root':browser,'tree':{name:{k:v for k,v in row.items()if k!='size'}for name,row in actual_donor.items()}}];records=[];source_copies=0;all_source_pages=0;dirs=set();unit=os.statvfs('/tmp').f_frsize
 for relative,row in intended.items():
  assert time.monotonic()-start<30;kind={k:v for k,v in row.items()if k!='size'};record=donor.choose_source(relative,kind,repo/relative,donors);assert record['canonicalStat']['st_size']==row['size'];records.append(record);page=rounded(row['size'],unit);all_source_pages+=page
  if not record['hardlinked']:source_copies+=page
  dirs.update(str(p)for p in Path(relative).parents)
 dependency_files=dependency_dirs=dependency_aliases=dependency_dir_blocks=alias_pages=0
 for relative in['node_modules','apps/web/node_modules','apps/mobile/node_modules','packages/shared/node_modules']:
  for base,children,files in os.walk(browser/relative,followlinks=False):
   assert time.monotonic()-start<30;base=Path(base);dependency_dirs+=1;dependency_dir_blocks+=base.lstat().st_blocks*512;dirs.add(str(base.relative_to(browser)))
   for name in children+files:
    q=base/name;s=q.lstat()
    if stat.S_ISLNK(s.st_mode):dependency_aliases+=1;alias_pages+=rounded(len(os.readlink(q))+4,unit)
    elif stat.S_ISREG(s.st_mode):dependency_files+=1
    elif not stat.S_ISDIR(s.st_mode):raise ValueError('unsupported installed type')
 assert dependency_files==64826 and dependency_aliases==82
 common=Path(git(repo,'rev-parse','--git-common-dir').decode().strip());common=common if common.is_absolute()else repo/common;common=common.resolve();tmp_device=os.stat('/tmp').st_dev;git_location='tmp'if common.stat().st_dev==tmp_device else'workspace'if common.stat().st_dev==os.stat('/workspace').st_dev else'devshm'if common.stat().st_dev==os.stat('/dev/shm').st_dev else'UNKNOWN';assert git_location!='UNKNOWN'
 fs={name:os.statvfs(path)for name,path in [('tmp','/tmp'),('shm','/dev/shm'),('workspace','/workspace')]};free={name:s.f_bavail*s.f_frsize for name,s in fs.items()};git_metadata=8*M;overlay_reserve=4*M;generated_pages=rounded(2772,unit)+rounded(1607,unit)+rounded(1564,unit)
 # Both historical strict384MiB output+928MiB floor and NEW prospective
 #256MiB output+800MiB floor remain visible. Kernel metadata is separately in512MiB prep/global actual, never assumed reclaimed.
 old_charge=all_source_pages+alias_pages+git_metadata+32*M+32*M+4*M+2*M
 charge=source_copies+alias_pages+generated_pages+overlay_reserve+32*M+32*M+2*M+unit+(git_metadata if git_location=='tmp'else 0)
 extra_workspace=git_metadata if git_location=='workspace'else 0;extra_shm=64*M+(git_metadata if git_location=='devshm'else 0);inode_need=len(records)+len(dirs)+dependency_aliases+1024
 fits=free['tmp']-charge>=800*M and free['workspace']-extra_workspace>=128*M and free['shm']-extra_shm>=288*M and fs['tmp'].f_favail>=inode_need and dependency_dir_blocks==0
 assert sum(f.stat().st_size for f in H.iterdir()if f.is_file())<overlay_reserve
 out.mkdir(mode=0o700);body=json.dumps(records,separators=(',',':'))+'\n';assert len(body.encode())<4*M;(out/'source-selection.json').write_text(body)
 result={'schema':'walkthu-h9-source-donor-forecast/v1','commit':a.commit,'sourceSelection':{'path':str(out/'source-selection.json'),'sha256':digest(out/'source-selection.json'),'rows':len(records)},'donorRoot':str(browser),'donorHead':'7da899b8fde236956e40f8df10411c81788d4a15','counts':{'linkedSourceBodies':sum(r['hardlinked']for r in records),'copiedSourceBodies':sum(not r['hardlinked']for r in records),'dependencyFiles':dependency_files,'dependencyAliases':dependency_aliases,'dependencyDirectories':dependency_dirs},'freeBytes':free,'legacy384Next928Floor':{'floorBytes':928*M,'copyAllChargeBytes':old_charge,'fitsBeforeCreation':free['tmp']-old_charge>=928*M,'shortfallBytes':max(0,928*M-(free['tmp']-old_charge))},'prospective256Next800Floor':{'nextOutputCapBytes':256*M,'liveTmpFloorBytes':512*M,'postPrepFloorBytes':800*M,'nextMarginBytes':32*M,'sourceCopyPages':source_copies,'sourceAllPages':all_source_pages,'aliasPages':alias_pages,'generatedPages':generated_pages,'overlayReserveBytes':overlay_reserve,'directoryBlockFallbackBytes':32*M,'additionalFreeMarginBytes':32*M,'historicalPartialAllowanceBytes':2*M,'gitPointerBytes':unit,'gitMetadataBytes':git_metadata,'gitMetadataFilesystem':git_location,'gitCommonDir':str(common),'directoryObservedBlocks':dependency_dir_blocks,'totalTmpChargeBytes':charge,'remainingTmpBytes':free['tmp']-charge,'inodeNeed':inode_need,'fits':fits},'memoryAdmitted':False,'status':'FORECAST_ONLY_REQUIRES_PREP_GO','limits':'Source Git+rawSHA donor hashing and dependency metadata only; no real dependency body hashing/population/cache/Next/browser. Prospective engineering model, not OS allocation upper bound. Own4GiB camera unchanged; Next256MiB becomes an actual fail-closed guard. Fresh512MiB prep/global memory admission required; source/physics/receipt windows unchanged.'};(out/'forecast.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result));return 0 if fits else 2
if __name__=='__main__':raise SystemExit(main())
