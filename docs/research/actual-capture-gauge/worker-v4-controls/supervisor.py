import os,sys,time,json,hashlib,subprocess,signal,resource
from pathlib import Path
root=Path('/tmp/walkthu-actual-capture-gauge');out=Path('/tmp/walkthu-gauge-worker-controls-v4');out.mkdir(exist_ok=False)
os.sched_setaffinity(0,{4})
base=root/'experiments/iphone-motion-check/camera-observations/gauge-worker'
paths=[p for p in base.rglob('*') if p.is_file() and p.name not in ['worker-program.js','worker-source.json']]
for folder in ['iphone-motion-check/camera-observations','ordinal-monocular-plan-session','ordinal-monocular-streaming-tracking','ordinal-monocular-streaming-bootstrap','ordinal-monocular-live-session','ordinal-monocular-vo','ordinal-monocular-vo-v2','ordinal-monocular-tracking-v2','ordinal-monocular-map-third-view','ordinal-monocular-map-extension','ordinal-streaming-lineage','ordinal-three-fix-plan-registration','visual-features','visual-descriptor-recovery','ordinal-monocular-map-recovery']:
 paths+=[p for p in (root/'experiments'/folder).glob('*') if p.suffix in ['.mjs','.js','.json']]
 paths+=[p for p in (root/'experiments'/folder/'vendor').glob('*') if p.is_file()]
 paths+=[p for p in (root/'experiments'/folder/'vendor-orb').glob('*') if p.is_file()]
paths+=list((root/'apps/mobile/src/indoor/live-gauge').glob('consumer.*'))
paths=[p for p in sorted(set(paths)) if p.name not in ['worker-program.js','worker-source.json']]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
before={str(p.relative_to(root)):sha(p) for p in paths};(out/'inputs.json').write_text(json.dumps(before,indent=2)+'\n')
commands=[['node','--max-old-space-size=256',str(base/'build-worker.mjs'),'/workspace/Walkthu/node_modules/esbuild/lib/main.js'],['node','--max-old-space-size=256','--test','--test-concurrency=1',str(base/'bridge.test.mjs')]]
results=[];peak=0;start=time.monotonic();os.environ['WALKTHU_GAUGE_WEBVIEW_PATH']='/tmp/walkthu-expo57-go-webview-source-evidence/unpacked/package';oom=Path('/sys/fs/cgroup/memory.events').read_text()
for index,cmd in enumerate(commands):
 violation=None;at=time.monotonic()
 with (out/f'{index}.txt').open('wb') as log:
  p=subprocess.Popen(cmd,cwd=root,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
  while p.poll() is None:
   rss=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024
   for d in Path('/proc').iterdir():
    if not d.name.isdigit():continue
    try:
     s=(d/'stat').read_text();parts=s[s.rfind(')')+2:].split()
     if int(parts[2])==p.pid:rss+=int((d/'statm').read_text().split()[1])*os.sysconf('SC_PAGE_SIZE')
    except(OSError,ValueError,IndexError):pass
   peak=max(peak,rss)
   if rss>512*1024**2:violation='512MiB-owncombined'
   if time.monotonic()-start>55:violation='55s-inner'
   if violation:os.killpg(p.pid,signal.SIGTERM);break
   time.sleep(.05)
  try:code=p.wait(timeout=2)
  except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);code=p.wait()
 results.append({'command':cmd,'exitCode':code,'elapsedSeconds':time.monotonic()-at,'violation':violation,'logSha256':sha(out/f'{index}.txt')})
 if code or violation:break
held=before=={str(p.relative_to(root)):sha(p) for p in paths}
receipt={'results':results,'sourceCount':len(paths),'sourceHeld':held,'combinedSampledPeakBytes':peak,'limitBytes':512*1024**2,'oomBefore':oom,'oomAfter':Path('/sys/fs/cgroup/memory.events').read_text(),'elapsedSeconds':time.monotonic()-start,'limits':'Actual authored controls; no WebView native/device execution. Sampled groupRSS+Python maxRSS, not continuous. Generatedsource is deliberate declaredoutput, excluded from inputhashes.'}
(out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt));print((out/f'{len(results)-1}.txt').read_text()[-6500:]);sys.exit(0 if held and len(results)==2 and all(r['exitCode']==0 and r['violation'] is None for r in results) else 1)
