import os,sys,time,json,hashlib,subprocess,signal,resource,shutil
from pathlib import Path
root=Path('/tmp/walkthu-actual-capture-gauge');lab=root/'experiments/iphone-motion-check';out=Path('/tmp/walkthu-gauge-worker-export-final');deps=Path('/workspace/scratch/indoor-expo-camera/experiments/iphone-motion-check/node_modules')
os.sched_setaffinity(0,{4})
webview=Path('/tmp/walkthu-expo57-go-webview-source-evidence/unpacked/package')
start=time.monotonic()
def sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  while data:=f.read(1024*1024):h.update(data)
 return h.hexdigest()
def inventory(base,paths):
 rows={}
 for p in paths:
  if p.is_symlink():rows[str(p.relative_to(base))]={'symlink':os.readlink(p)}
  elif p.is_file():rows[str(p.relative_to(base))]={'bytes':p.stat().st_size,'sha256':sha(p)}
 return rows
sourcepaths=[root/os.fsdecode(p) for p in subprocess.check_output(['git','ls-files','-z'],cwd=root).split(b'\0') if p]
dep_paths=sorted(deps.rglob('*'));before={'sources':inventory(root,sourcepaths),'dependencies':inventory(deps,dep_paths),'webview':inventory(webview,sorted(webview.rglob('*')))}
(out/'inputs.json').write_text(json.dumps(before,separators=(',',':'))+'\n')
cmd=['node','--max-old-space-size=768','node_modules/expo/bin/cli','export','--platform','ios','--no-bytecode','--max-workers','1','--output-dir',str(out/'ios')]
env=dict(os.environ);env.update({'CI':'1','EXPO_OFFLINE':'1','EXPO_NO_TELEMETRY':'1','TMPDIR':str(out/'tmp'),'BABEL_CACHE_PATH':str(out/'babel.json'),'XDG_CACHE_HOME':str(out/'cache')});env['EXPO_HOME']=str(out/'expo-home');env['WALKTHU_GAUGE_WEBVIEW_PATH']=str(webview)
oom_before=Path('/sys/fs/cgroup/memory.events').read_text();peak=0;violation=None;gapmax=0;last=time.monotonic()
with (out/'metro.txt').open('wb') as log:
 proc=subprocess.Popen(cmd,cwd=lab,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
 pgid=proc.pid
 while proc.poll() is None:
  clock=time.monotonic();gapmax=max(gapmax,clock-last);last=clock
  rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024
  for d in Path('/proc').iterdir():
   if not d.name.isdigit():continue
   try:
    stat=(d/'stat').read_text();s=stat[stat.rfind(')')+2:].split()
    if int(s[2])==pgid:rss+=int((d/'statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
   except(OSError,ValueError,IndexError):pass
  peak=max(peak,rss)
  if rss>1024**3:violation='combined-process-group-and-supervisor-rss-over-1GiB'
  if clock-start>230:violation='230-second-inner-deadline'
  if shutil.disk_usage('/tmp').free<512*1024**2 or shutil.disk_usage('/workspace').free<128*1024**2:violation='disk-floor'
  if (out/'metro.txt').stat().st_size>4*1024**2:violation='4MiB-log-budget'
  if violation:os.killpg(pgid,signal.SIGTERM);break
  time.sleep(.1)
 try:code=proc.wait(timeout=2)
 except subprocess.TimeoutExpired:os.killpg(pgid,signal.SIGKILL);code=proc.wait()
after={'sources':inventory(root,sourcepaths),'dependencies':inventory(deps,dep_paths),'webview':inventory(webview,sorted(webview.rglob('*')))}
held=before==after
remaining=[]
for d in Path('/proc').iterdir():
 if not d.name.isdigit():continue
 try:
  stat=(d/'stat').read_text();s=stat[stat.rfind(')')+2:].split()
  if int(s[2])==pgid:remaining.append(int(d.name))
 except(OSError,ValueError,IndexError):pass
artifacts={str(p.relative_to(out)): {'bytes':p.stat().st_size,'sha256':sha(p)} for p in (out/'ios').rglob('*') if p.is_file()} if (out/'ios').exists() else {}
receipt={'command':cmd,'elapsedSeconds':time.monotonic()-start,'exitCode':code,'sourceCount':len(before['sources']),'dependencyEntryCount':len(before['dependencies']),'webviewEntryCount':len(before['webview']),'sourceAndDependenciesHeld':held,'combinedSampledPeakBytes':peak,'limitBytes':1024**3,'maximumSampleGapSeconds':gapmax,'violation':violation,'ownedGroupId':pgid,'remainingGroupPids':remaining,'oomBefore':oom_before,'oomAfter':Path('/sys/fs/cgroup/memory.events').read_text(),'inputsSha256':sha(out/'inputs.json'),'logSha256':sha(out/'metro.txt'),'artifacts':artifacts,'limits':'Actual offline iOS JavaScript Metro export only; no native launch, physical sensors or path accuracy. RSS sampled, not continuous. Protected SDK57 and exactWebView13.16.1 package bytes held; generated cache confined to own TMPDIR/EXPO_HOME/cache.'}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));print((out/'metro.txt').read_text()[-6000:]);sys.exit(0 if code==0 and held and violation is None and not remaining else 1)
