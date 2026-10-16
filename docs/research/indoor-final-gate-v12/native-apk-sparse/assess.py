import pathlib,os,json,subprocess,hashlib,collections,time
root=pathlib.Path('/workspace/scratch/indoor-native-apk');reference=pathlib.Path('/workspace/scratch/indoor-runtime')
cones=['node_modules','apps/mobile','apps/web/scripts','packages/shared','docs/agents','scripts','experiments/android-local-apk/__pycache__','experiments/native-worker-vio','experiments/visual-features','experiments/original-flow-native-runtime','experiments/basalt-frontend-pipeline','experiments/public-worker-vio','experiments/go-webview-vio-bridge','experiments/native-auxiliary-adapter','experiments/basalt-generic-context','experiments/basalt-generic-native-worker','experiments/basalt-native-quality','experiments/go-vio-runtime','experiments/basalt-vio-reactor','experiments/basalt-vio-browser','experiments/basalt-incremental-support']
ancestors={'.'}
for c in cones:
 p=pathlib.PurePosixPath(c)
 for parent in p.parents:ancestors.add(str(parent))
def keep(rel):
 return str(pathlib.PurePosixPath(rel).parent) in ancestors or any(rel==c or rel.startswith(c+'/') for c in cones)
paths=[s.decode() for s in subprocess.check_output(['git','ls-files','-z'],cwd=root).split(b'\0') if s]
remove=[];groups=collections.defaultdict(lambda:{'bytes':0,'allocated':0,'files':0});total=0;retained=0
for rel in paths:
 p=root/rel;s=p.lstat();total+=s.st_blocks*512
 if keep(rel):retained+=s.st_blocks*512;continue
 item={'path':rel,'bytes':s.st_size,'allocated':s.st_blocks*512,'inode':s.st_ino,'device':s.st_dev,'nlink':s.st_nlink};remove.append(item)
 key='/'.join(rel.split('/')[:2]) if '/' in rel else '(root files)';d=groups[key];d['bytes']+=s.st_size;d['allocated']+=s.st_blocks*512;d['files']+=1
# Only stat metadata for processes; record matches against the proposed removed exact files/directories.
remove_set={str(root/x['path']) for x in remove};refs=[];unknown=[];count=0
removed_ancestors=set();retained_ancestors=set()
for relative in paths:
 target=removed_ancestors if str(root/relative) in remove_set else retained_ancestors
 for parent in pathlib.PurePosixPath(relative).parents:target.add(str(root/str(parent)))
removed_dirs=removed_ancestors-retained_ancestors
prefixes=[str(root/'docs/research'),str(root/'apps/web/src')]
def removed(v):
 v=v.removesuffix(' (deleted)')
 return v in remove_set or v in removed_dirs
for p in pathlib.Path('/proc').glob('[0-9]*'):
 try:f=(p/'stat').read_text().split(') ')[1].split();state=f[0];uid=p.stat().st_uid
 except (OSError,IndexError,ValueError):continue
 count+=1
 for leaf in ['cwd','exe']:
  try:
   v=os.readlink(p/leaf)
   if removed(v):refs.append({'pid':int(p.name),'kind':leaf,'target':v})
  except (FileNotFoundError,ProcessLookupError):pass
  except PermissionError:
   if state!='Z':unknown.append({'pid':int(p.name),'kind':leaf,'uid':uid})
 try:
  for fd in (p/'fd').iterdir():
   try:
    v=os.readlink(fd)
    if removed(v):refs.append({'pid':int(p.name),'kind':'fd','target':v})
   except (FileNotFoundError,ProcessLookupError):pass
   except PermissionError:
    if state!='Z':unknown.append({'pid':int(p.name),'kind':'fdlink','uid':uid})
 except (FileNotFoundError,ProcessLookupError):pass
 except PermissionError:
  if state!='Z':unknown.append({'pid':int(p.name),'kind':'fd-directory','uid':uid})
 try:
  for line in (p/'maps').read_text().splitlines():
   fields=line.split(maxsplit=5)
   if len(fields)==6 and removed(fields[5]):refs.append({'pid':int(p.name),'kind':'maps','target':fields[5]})
 except (FileNotFoundError,ProcessLookupError):pass
 except PermissionError:
  if state!='Z':unknown.append({'pid':int(p.name),'kind':'maps','uid':uid})
# Installed dependency namespaces only; no directory traversal into dependency contents.
wts=[s[9:] for s in subprocess.check_output(['git','worktree','list','--porcelain'],cwd=root,text=True).splitlines() if s.startswith('worktree ')];aliases=[];alias_count=0
for w in wts:
 wt=pathlib.Path(w)
 for base in [wt/'node_modules',*list((wt/'apps').glob('*/node_modules')),*list((wt/'packages').glob('*/node_modules'))]:
  entries=[base]
  for sub in [base/'.bin',base/'@walkthrough']:
   if sub.is_dir():entries+=list(sub.iterdir())
  for p in entries:
   if p.is_symlink():
    alias_count+=1;v=str(p.resolve())
    if removed(v):aliases.append({'path':str(p),'resolved':v})
status=subprocess.check_output(['git','status','--porcelain=v1'],cwd=root,text=True)
ignored=subprocess.check_output(['git','status','--porcelain=v1','--untracked-files=normal','--ignored'],cwd=root,text=True)
tracked_clean=not subprocess.check_output(['git','diff','HEAD','--name-only'],cwd=root,text=True)
b={'schema':'walkthu-native-apk-sparse-assessment-v1','time_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'status':'source-only-proposal-no-mutation','root':str(root),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=root,text=True).strip(),'retained_branch':subprocess.check_output(['git','symbolic-ref','HEAD'],cwd=root,text=True).strip(),'tracked_clean':tracked_clean,'git_status':status,'ignored_summary':ignored,'cones':cones,'future_absent_cones':[c for c in cones if not (root/c).exists()],'tracked_files':len(paths),'tracked_allocated_bytes':total,'proposed_removed_files':len(remove),'proposed_removed_allocated_bytes':sum(d['allocated'] for d in remove),'proposed_retained_allocated_bytes':retained,'removed_groups':dict(sorted(groups.items(),key=lambda x:-x[1]['allocated'])),'candidate_process_references':refs,'processes_stat_scanned':count,'unreadable_live_process_checks':unknown,'alias_count':alias_count,'removed_path_dependency_aliases':aliases,'protected_generated_paths':['apps/mobile/modules/walkthu-arcore-pose/android/build','apps/mobile/modules/walkthu-camera-handoff/android/build','apps/mobile/modules/walkthu-indoor-capture/android/build','apps/mobile/modules/walkthu-vio-assets/android/build','apps/mobile/.env','apps/mobile/.expo','apps/mobile/android','apps/mobile/node_modules','node_modules','experiments/android-local-apk/__pycache__'],'all_protected_generated_paths_in_cones':all(keep(p+'/SENTINEL') for p in ['apps/mobile','node_modules','experiments/android-local-apk/__pycache__']),'source_inputs_reference':{'path':str(reference/'experiments/android-local-apk/build.py'),'sha256':hashlib.sha256((reference/'experiments/android-local-apk/build.py').read_bytes()).hexdigest()},'owners':'Mono/Tracking report no oldNativeAPK docs/web/experiments absolute pins; Mono warns final generic/import closure not yet frozen. Root current plans use ROOT only.','limits':['Metadata byte estimate only; block counts may include shared/hardlinked files and concurrent writers.','No mutation performed; future actual latest source/Metro export still requires fresh validation.','UID0 infrastructure unreadable remainsUNKNOWN; no global open-FD absence claim.','Root node_modules must be explicitly in cone: Git may remove ignored-only directories excluded by sparse rules.','Keep full pipeline and helper scopes until actual latest runtime imports/assets close; not an asserted theoretical minimum.']}
# Separate key avoids ambiguous status from git text.
b['assessment_state']='proposal-only';pathlib.Path('/tmp/walkthu-native-apk-sparse-assessment.json').write_text(json.dumps(b,indent=2)+'\n');pathlib.Path('/tmp/walkthu-native-apk-sparse-removed-paths.json').write_text(json.dumps(remove,indent=2)+'\n')
print(json.dumps({k:b[k] for k in ['head','tracked_clean','cones','future_absent_cones','tracked_files','proposed_removed_files','proposed_removed_allocated_bytes','proposed_retained_allocated_bytes','removed_groups','candidate_process_references','unreadable_live_process_checks','alias_count','removed_path_dependency_aliases']},indent=2))
