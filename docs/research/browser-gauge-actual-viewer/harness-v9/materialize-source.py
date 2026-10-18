"""Deferred admitted H9 selected-source population; no checkout-copy-first."""
import argparse,hashlib,json,os,time,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('h9_donor',Path(__file__).with_name('source-donor.py'));donor=importlib.util.module_from_spec(spec);spec.loader.exec_module(donor)
p=argparse.ArgumentParser();p.add_argument('--repo',required=True);p.add_argument('--commit',required=True);p.add_argument('--closure',required=True);p.add_argument('--selection',required=True);p.add_argument('--selection-sha256',required=True);p.add_argument('--overlay',required=True);p.add_argument('--output',required=True);p.add_argument('--deadline',required=True,type=float);a=p.parse_args();root=Path('/tmp/walkthu-browser-gauge-actual-viewer-v9');overlay=Path(a.overlay).resolve();out=Path(a.output)
def guard():
 assert time.monotonic()<a.deadline,'shared175s source+dependencies work deadline'
 assert os.statvfs('/tmp').f_bavail*os.statvfs('/tmp').f_frsize>=800*1024**2
 assert os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize>=128*1024**2
 assert os.statvfs('/dev/shm').f_bavail*os.statvfs('/dev/shm').f_frsize>=288*1024**2
closure=json.loads(Path(a.closure).read_text());body=Path(a.selection).read_bytes();assert hashlib.sha256(body).hexdigest()==a.selection_sha256;rows=json.loads(body)
assert closure['reviewedCommit']==a.commit and closure['closureReviewed']is True and rows
assert overlay==Path(__file__).resolve().parent and sum(q.stat().st_size for q in overlay.iterdir()if q.is_file())<4*1024**2
assert not out.exists()and not out.is_symlink()and out.parent.resolve().is_relative_to(Path('/dev/shm'))
for row in rows:
 guard();assert Path(row['canonical'])==Path(a.repo)/row['relative'];assert donor.meta(row['canonical'])==row['canonicalStat']and donor.meta(row['selected'])==row['selectedStat'];assert donor.hashes(row['canonical'])==donor.hashes(row['selected'])==(row['sha256'],row['gitBlob'])
guard();donor.initialize_empty_worktree(a.repo,root,'qa/browser-gauge-actual-viewer-v9',a.commit,[row['relative']for row in rows],closure['paths']);out.mkdir(mode=0o700)
changed={};created=[]
for row in rows:guard();created.append(donor.populate_file(row,root,changed))
# Final-after-all-links source stats. Only the copied config subsequently has
# the one declared mutation; no hardlinked donor is ever edited.
final=donor.final_records(created)
for selected in closure['paths']:assert(root/selected).exists(),'required selected path absent: '+selected
for item in overlay.iterdir():
 guard();assert item.is_file()and not item.is_symlink();target=root/'docs/research/browser-gauge-actual-viewer/harness-v9'/item.name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(item.read_bytes())
host=root/'docs/research/browser-gauge-actual-viewer/host.tsx';route=root/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx';assert host.is_file()and not route.exists();route.parent.mkdir(parents=True);route.write_bytes(host.read_bytes())
config=root/'apps/web/next.config.ts';original=config.read_bytes();anchor=b'  experimental: {\n';assert original.count(anchor)==1;assert not next(row for row in final if row['relative']=='apps/web/next.config.ts')['hardlinked'];patched=original.replace(anchor,anchor+b'    turbopackFileSystemCacheForDev: false,\n');config.write_bytes(patched);(root/'docs/research/browser-gauge-actual-viewer/harness-v9/next.config.original.txt').write_bytes(original)
for row in final:
 if row['relative']=='apps/web/next.config.ts':row['declaredMutation']={'exactInsertion':'    turbopackFileSystemCacheForDev: false,\n','finalSha256':hashlib.sha256(patched).hexdigest(),'finalTargetStat':donor.meta(config),'originalRetained':str(root/'docs/research/browser-gauge-actual-viewer/harness-v9/next.config.original.txt')}
guard();(out/'source-materialization.json').write_text(json.dumps(final,separators=(',',':'))+'\n');receipt={'passed':True,'commit':a.commit,'selectionSha256':a.selection_sha256,'sourceBodies':len(final),'sourceHardlinked':sum(row['hardlinked']for row in final),'sourceCopied':sum(not row['hardlinked']for row in final),'canonicalSelectedBodiesVerifiedBeforeDeclaredConfigDelta':True,'sourceManifestSha256':hashlib.sha256((out/'source-materialization.json').read_bytes()).hexdigest(),'onlyConfigInsertion':'    turbopackFileSystemCacheForDev: false,\n','limits':'New source bodies only; source donor original bodies/dev/inode/size/mtime preserved. Expected source nlink/ctime changes and final stats recorded after all source links; copied config declared delta explicit. No install/cache/Next/browser; shared deadline inherited.'};(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt))
