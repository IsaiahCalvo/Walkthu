import os,pathlib,json,subprocess,time
candidates=json.loads(pathlib.Path('/tmp/walkthu-overlay-candidates-stage2.json').read_text());paths=[d['path'] for d in candidates if d.get('exists') and d['status']['output']==''];result={'schema':'walkthu-overlay-retirement-scan-v1','time_utc':time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()),'candidates':candidates,'scanned_paths':paths,'active_references':[],'unreadable':[]}
def inside(value):return any(value==p or value.startswith(p+'/') for p in paths)
process_count=0;fd_count=0;map_count=0
for p in pathlib.Path('/proc').glob('[0-9]*'):
 process_count+=1
 try:
  f=(p/'stat').read_text().split(') ')[1].split();state=f[0];uid=p.stat().st_uid
 except (OSError,ValueError,IndexError):continue
 for leaf in ['cwd','exe']:
  try:
   v=os.readlink(p/leaf)
   if inside(v):result['active_references'].append({'pid':int(p.name),'kind':leaf,'target':v})
  except (FileNotFoundError,ProcessLookupError):pass
  except PermissionError:result['unreadable'].append({'pid':int(p.name),'kind':leaf,'uid':uid,'state':state})
 try:
  for fd in (p/'fd').iterdir():
   try:
    v=os.readlink(fd);fd_count+=1
    if inside(v):result['active_references'].append({'pid':int(p.name),'kind':'fd','target':v})
   except (FileNotFoundError,ProcessLookupError):pass
   except PermissionError:result['unreadable'].append({'pid':int(p.name),'kind':'fd-link','uid':uid,'state':state})
 except (FileNotFoundError,ProcessLookupError):pass
 except PermissionError:result['unreadable'].append({'pid':int(p.name),'kind':'fd-directory','uid':uid,'state':state})
 try:
  for line in (p/'maps').read_text().splitlines():
   fields=line.split(maxsplit=5)
   if len(fields)==6 and inside(fields[5]):result['active_references'].append({'pid':int(p.name),'kind':'maps','target':fields[5]})
  map_count+=1
 except (FileNotFoundError,ProcessLookupError):pass
 except PermissionError:result['unreadable'].append({'pid':int(p.name),'kind':'maps','uid':uid,'state':state})
result.update(process_count=process_count,fd_count=fd_count,maps_read=map_count)
worktrees=[x[9:] for x in subprocess.check_output(['git','worktree','list','--porcelain'],text=True).splitlines() if x.startswith('worktree ')];aliases=[];count=0;outbound=[]
for w in worktrees:
 wt=pathlib.Path(w);roots=[wt/'node_modules']+list((wt/'apps').glob('*/node_modules'))+list((wt/'packages').glob('*/node_modules'))
 for base in roots:
  if not base.exists() and not base.is_symlink():continue
  entries=[base]
  for sub in [base/'.bin',base/'@walkthrough',base/'@electric-sql']:
   if sub.is_dir():entries.extend(sub.iterdir())
  for entry in entries:
   if entry.is_symlink():
    count+=1;target=str(entry.resolve())
    if inside(target):
     record={'path':str(entry),'target':target}
     if inside(str(entry)):outbound.append(record)
     else:aliases.append(record)
result.update(alias_count=count,inbound_aliases=aliases,candidate_internal_aliases=outbound,alias_scope='all registered worktree module roots, apps/* and packages/* module roots, .bin/@walkthrough/@electric-sql symlinks transitively resolved')
result['overlay_free_bytes']=os.statvfs('/workspace').f_bavail*os.statvfs('/workspace').f_frsize
pathlib.Path('/tmp/walkthu-overlay-retirement-scan-stage2.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k not in ['candidates','unreadable']},indent=2));print('unreadable summary',json.dumps({'live':[x for x in result['unreadable'] if x['state']!='Z'],'zombie_count':len([x for x in result['unreadable'] if x['state']=='Z'])}))
