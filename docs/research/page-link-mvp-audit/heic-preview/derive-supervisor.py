import json, os, pathlib, resource, signal, subprocess, time, sys
root=pathlib.Path('/workspace/scratch/page-link-mvp-audit')
out=pathlib.Path('/tmp/walkthu-heic-derive-actual');out.mkdir(exist_ok=True)
argv=['taskset','-c','0',sys.executable,str(root/'docs/research/page-link-mvp-audit/heic-preview/derive-fixture.py'),'/tmp/walkthu-heic-source.png',str(root/'apps/web/src/components/viewer/page-links/fixtures/authored-page.heic'),str(out)]
start=time.monotonic(); reason=None; peak=0; peak_threads=0
with (out/'stdout.log').open('w') as stdout,(out/'stderr.log').open('w') as stderr:
 p=subprocess.Popen(argv,stdout=stdout,stderr=stderr,start_new_session=True,env={**os.environ,'OMP_NUM_THREADS':'1','MAGICK_THREAD_LIMIT':'1'})
 while p.poll() is None:
  rss=0;threads=0
  for f in pathlib.Path('/proc').glob('[0-9]*/stat'):
   try:
    fields=f.read_text().split(') ')[1].split()
    if int(fields[2])==p.pid:
     status=(f.parent/'status').read_text().splitlines()
     rss+=sum(int(s.split()[1])*1024 for s in status if s.startswith('VmRSS:'))
     threads+=sum(int(s.split()[1]) for s in status if s.startswith('Threads:'))
   except (OSError,ValueError,IndexError):pass
  peak=max(peak,rss);peak_threads=max(peak_threads,threads)
  if time.monotonic()-start>30 or rss>128*1024**2:
   reason='time-cap' if time.monotonic()-start>30 else 'rss-cap';os.killpg(p.pid,signal.SIGTERM);break
  time.sleep(.05)
 try:p.wait(timeout=2)
 except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
try:os.killpg(p.pid,0);absent=False
except ProcessLookupError:absent=True
r={'argv':argv,'elapsed_s':time.monotonic()-start,'exit_code':p.returncode,'failure':reason,'peak_group_rss_bytes':peak,'peak_group_threads':peak_threads,'group_absent':absent,'memory_cap_bytes':128*1024**2,'wall_cap_s':30,'output_cap_bytes':1048576}
(out/'receipt.json').write_text(json.dumps(r,indent=2)+'\n');print(json.dumps(r))
