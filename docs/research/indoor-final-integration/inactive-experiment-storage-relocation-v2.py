import pathlib,hashlib,shutil,json,time,os,datetime
start=time.monotonic();base=pathlib.Path('/tmp/walkthu-preserved-inactive-experiments-1848-v2');base.mkdir(exist_ok=False)
roots=[pathlib.Path('/workspace/scratch/openvins-calibration-external'),pathlib.Path('/workspace/scratch/motion-20hz-admission-external'),pathlib.Path('/workspace/scratch/motion-20hz-admission-completion-external'),pathlib.Path('/workspace/scratch/hapt-data'),pathlib.Path('/workspace/scratch/harth-activity-data')]
out=pathlib.Path('/workspace/scratch/indoor-runtime/docs/research/indoor-final-integration/inactive-experiment-storage-relocation-v2.json')
r={'started_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'source_script_sha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),'status':'running','records':[]}
def save():out.write_text(json.dumps(r,indent=2)+'\n')
def inv(root):
 rows=[]
 for p in sorted(root.rglob('*')):
  if p.is_symlink():
   rows.append([str(p.relative_to(root)),0,'symlink:'+os.readlink(p)]);continue
  if p.is_file():rows.append([str(p.relative_to(root)),p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest()])
 return rows
def opened(root):
 n=0
 for proc in pathlib.Path('/proc').iterdir():
  if not proc.name.isdigit():continue
  try:
   for fd in (proc/'fd').iterdir():
    try:n+=os.readlink(fd).startswith(str(root)+'/')
    except OSError:pass
  except OSError:pass
 return n
save()
try:
 for i,src in enumerate(roots):
  if src.is_symlink() or opened(src):raise ValueError('active or already linked source')
  before=inv(src);dst=base/(str(i)+'-'+src.name)
  shutil.copytree(src,dst,copy_function=shutil.copy2,symlinks=True)
  copied=inv(dst);after=inv(src)
  if before!=copied or before!=after or opened(src):raise ValueError('copy/source differs or became active')
  sha=hashlib.sha256(json.dumps(before,separators=(',',':')).encode()).hexdigest()
  backup=src.with_name(src.name+'.preserved-relocation-backup')
  src.rename(backup)
  try:src.symlink_to(dst,target_is_directory=True)
  except Exception:backup.rename(src);raise
  if inv(src)!=before:raise ValueError('final path mismatch')
  shutil.rmtree(backup)
  r['records'].append({'original_path':str(src),'preserved_path':str(dst),'files':len(before),'bytes':sum(x[1] for x in before),'inventory_sha256':sha,'copy_and_source_and_final_link_match':True,'open_fds_before_and_after_copy':0})
  save()
 r['status']='passed'
except Exception as e:r['status']='failed';r['failure']=repr(e);raise
finally:r['elapsed_s']=time.monotonic()-start;save();print(json.dumps(r))
