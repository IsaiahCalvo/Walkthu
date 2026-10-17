import hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
ROOT=Path('/tmp/walkthu-descriptor-matcher')
BASE=ROOT/'experiments/visual-descriptor-recovery'
OUT=Path('/tmp/walkthu-orb-extractor-evidence-1')
NODE=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
MANIFEST=BASE/'vendor-orb/sources.json'
MANIFEST_SHA='b8ccce53b8dc1d1d141f2f7d01bc0b4178b37be70513dcfa666ee961976cd363'
NODE_SHA='bc17c508ffeed0ec622934f9b7fa72f8e78da65350e63c3eceb56fa688aa5e12'
OUT.mkdir(exist_ok=False)
def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as stream:
  for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
if digest(MANIFEST)!=MANIFEST_SHA:raise RuntimeError('manifest-pre-guard')
manifest=json.loads(MANIFEST.read_text())
paths=[BASE/e['path'] for e in manifest['files']]+[MANIFEST]
def hashes():
 return {str(p.relative_to(ROOT)):{'bytes':p.stat().st_size,'sha256':digest(p)} for p in paths}
def events():return Path('/sys/fs/cgroup/memory.events').read_text()
def identity(pid):
 try:
  stat=Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
  return {'pid':pid,'start_ticks':int(stat[19]),'process_group':int(stat[2])}
 except (OSError,ValueError,IndexError):return {'pid':pid,'identity':'unknown'}
pre=hashes()
for e in manifest['files']:
 p=BASE/e['path']
 if p.stat().st_size!=e['bytes'] or digest(p)!=e['sha256']:raise RuntimeError('source-pre-guard')
node_pre=digest(NODE)
if node_pre!=NODE_SHA:raise RuntimeError('node-pre-guard')
before_events=events()
baseline=int(Path('/sys/fs/cgroup/memory.current').read_text())
admission_total=baseline+256*1024*1024+6*1024**3
if admission_total>=15*1024**3:raise RuntimeError('conservative-shared-memory-admission')
tmp_stat=os.statvfs('/tmp');workspace_stat=os.statvfs('/workspace')
tmp_free=tmp_stat.f_bavail*tmp_stat.f_frsize;workspace_free=workspace_stat.f_bavail*workspace_stat.f_frsize
if tmp_free<512*1024**2 or workspace_free<128*1024**2:raise RuntimeError('disk-floors')
if 2 not in os.sched_getaffinity(0):raise RuntimeError('cpu2-unavailable')
argv=[str(NODE),'--max-old-space-size=128','--test-isolation=none','--test','experiments/visual-descriptor-recovery/extractor.test.mjs']
start=time.monotonic()
p=subprocess.Popen(argv,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True,preexec_fn=lambda:os.sched_setaffinity(0,{2}))
child_identity=identity(p.pid);timed_out=False
try:stdout,stderr=p.communicate(timeout=40)
except subprocess.TimeoutExpired:
 timed_out=True;os.killpg(p.pid,signal.SIGKILL);stdout,stderr=p.communicate()
elapsed=time.monotonic()-start
try:os.killpg(p.pid,0);group_absent=False
except ProcessLookupError:group_absent=True
if not group_absent:os.killpg(p.pid,signal.SIGKILL)
post=hashes();node_post=digest(NODE)
version=subprocess.check_output([str(NODE),'--version'],text=True).strip()
max_child=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
max_parent=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
own_upper=(max_child+max_parent)*1024
after_events=events()
passed=(p.returncode==0 and not timed_out and pre==post and node_pre==node_post and group_absent
 and own_upper<=256*1024*1024 and before_events==after_events)
(OUT/'stdout.txt').write_bytes(stdout);(OUT/'stderr.txt').write_bytes(stderr)
proof={'schema':'walkthu-authored-orb-extractor-check/v1','status':'pass' if passed else 'failed',
 'base_commit':'8e73ded56b51ffb3655c28543dd6e8c1c51af110','supervisor_sha256':digest(Path(__file__)),
 'manifest_sha256':MANIFEST_SHA,'argv':argv,'node_version':version,'cpu_affinity':[2],
 'node_sha256_pre':node_pre,'node_sha256_post':node_post,'inputs':pre,'post_inputs_equal':pre==post,
 'child_identity':child_identity,'child_returncode':p.returncode,'child_elapsed_seconds':elapsed,
 'child_timed_out':timed_out,'child_process_group_absent_after_wait':group_absent,
 'maximum_child_rss_kib':max_child,'maximum_supervisor_rss_kib':max_parent,
 'conservative_own_rss_upper_bytes':own_upper,'baseline_shared_memory_bytes':baseline,
 'conservative_admission_total_bytes':admission_total,'memory_events_before':before_events,'memory_events_after':after_events,
 'tmp_free_bytes_at_admission':tmp_free,'workspace_free_bytes_at_admission':workspace_free,
 'stdout_sha256':hashlib.sha256(stdout).hexdigest(),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
 'limits':{'test_timeout_seconds':40,'cleanup_and_publication_reserve_seconds':5,'node_heap_mib':128,'admission_own_mib':256,'admission_other_mib':6144,'conservative_shared_floor_gib':15},
 'evidence_limits':['Authored grayscale arrays and provided points only; no external images or customer data.',
 'Actual Node24 ESM/real upstream JSFeat ORB; single process test isolation disabled.',
 'Only synthetic rotation/translation invariance under the declared profile is tested; no viewpoint or scale qualification.',
 'Own RSS upper bound sums supervisor high-water and maximum child high-water, not simultaneous sampled RSS.',
 'The child RSS high-water includes the short node --version helper as well as the test process.',
 'Heap limit is not an RSS limit; global memory counters also include unrelated workspace processes.',
 'No physical pose, map recovery, frame-clock calibration, phone runtime, app defaults, npm verify or lint is qualified.']}
(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n')
print(stdout.decode());print(json.dumps(proof,indent=2))
raise SystemExit(0 if passed else 1)
