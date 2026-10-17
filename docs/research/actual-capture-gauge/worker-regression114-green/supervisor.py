import os,sys,time,json,hashlib,subprocess,signal,resource
from pathlib import Path
root=Path('/tmp/walkthu-actual-capture-gauge');out=Path('/tmp/walkthu-gauge-worker-regression114-green');out.mkdir(exist_ok=False);os.sched_setaffinity(0,{4});os.environ['WALKTHU_GAUGE_WEBVIEW_PATH']='/tmp/walkthu-expo57-go-webview-source-evidence/unpacked/package'
paths=[root/'experiments/iphone-motion-check/App.js',root/'experiments/iphone-motion-check/metro.config.js']
paths+=list((root/'experiments/iphone-motion-check/camera-observations').glob('*.js'))+list((root/'experiments/iphone-motion-check/camera-observations').glob('*.mjs'))+list((root/'experiments/iphone-motion-check/camera-observations').glob('*.cjs'))+list((root/'experiments/iphone-motion-check/camera-observations').glob('*.json'))
paths+=list((root/'apps/mobile/src/indoor/live-gauge').glob('consumer.*'))
for dirname in ['ordinal-monocular-plan-session','ordinal-monocular-streaming-tracking','ordinal-monocular-streaming-bootstrap','ordinal-monocular-live-session','ordinal-monocular-vo','ordinal-monocular-vo-v2','ordinal-monocular-tracking-v2','ordinal-monocular-map-third-view','ordinal-monocular-map-extension','ordinal-streaming-lineage','ordinal-three-fix-plan-registration','ordinal-monocular-map-recovery','visual-descriptor-recovery']:
 paths+=list((root/'experiments'/dirname).rglob('*.mjs'))+list((root/'experiments'/dirname).rglob('*.cjs'))
paths+=[root/'experiments/visual-features'/p for p in ['tracker.js','feature-observations.js','vendor/jsfeat-selected.cjs']]
paths+=list((root/'experiments/iphone-motion-check').glob('*.js'))+list((root/'experiments/iphone-motion-check').glob('*.mjs'))+list((root/'experiments/iphone-motion-check').glob('*.json'))
paths+=list((root/'experiments/iphone-motion-check/camera-observations/gauge-worker').rglob('*'));paths=[p for p in paths if p.is_file()];paths=sorted(set(paths));hashes=lambda:{str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in paths}
before=hashes();(out/'inputs.json').write_text(json.dumps(before,indent=2)+'\n')
cmd=['node','--max-old-space-size=256','--test','--test-concurrency=1']+[str(p.relative_to(root)) for p in sorted((root/'experiments/iphone-motion-check').glob('*.test.js'))]+[str(p.relative_to(root)) for p in sorted((root/'experiments/iphone-motion-check/camera-observations').glob('*.test.js'))]+['experiments/iphone-motion-check/camera-observations/live-gauge-controller.test.mjs','experiments/iphone-motion-check/camera-observations/readback-profile.test.mjs','experiments/iphone-motion-check/camera-observations/gauge-worker/bridge.test.mjs']
start=time.monotonic();peak=0;violation=None
with (out/'tests.tap').open('wb') as log:
 proc=subprocess.Popen(cmd,cwd=root,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
 while proc.poll() is None:
  rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024
  for d in Path('/proc').iterdir():
   if not d.name.isdigit():continue
   try:
    stat=(d/'stat').read_text();after=stat[stat.rfind(')')+2:].split()
    if int(after[2])==proc.pid:rss+=int((d/'statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
   except (OSError,ValueError,IndexError):pass
  peak=max(peak,rss)
  if rss>512*1024**2:violation='512MiB-combined-rss'
  if time.monotonic()-start>55:violation='55-second-supervisor'
  if violation:os.killpg(proc.pid,signal.SIGTERM);break
  time.sleep(.05)
 try:code=proc.wait(timeout=2)
 except subprocess.TimeoutExpired:os.killpg(proc.pid,signal.SIGKILL);code=proc.wait()
after=hashes();held=before==after
receipt={'command':cmd,'elapsedSeconds':time.monotonic()-start,'exitCode':code,'sourceCount':len(before),'sourceHeld':held,'combinedSampledPeakBytes':peak,'limitBytes':512*1024**2,'violation':violation,'tapSha256':hashlib.sha256((out/'tests.tap').read_bytes()).hexdigest(),'limits':'Sampled process group RSS plus supervisor max RSS; gaps below .1s expected, not continuous; No native host execution. One authored ReactDOM/jsdom error-boundary render; other controls are source/Node lifecycle/actual numerical consumer.'}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));print((out/'tests.tap').read_text()[-5500:]);sys.exit(0 if code==0 and held and violation is None else 1)
