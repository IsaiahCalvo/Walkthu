import hashlib,json,os,resource,signal,subprocess,time
from pathlib import Path
ROOT=Path('/tmp/walkthu-descriptor-matcher')
OUT=Path('/tmp/walkthu-descriptor-matcher-evidence-v2')
NODE=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node')
EXPECTED={
 'matcher.mjs':'e4fa50a1f8538f02a049b24c86fb8ac0127063004689aab7e885300299c39c91',
 'matcher.test.mjs':'b8e697fbf6bff1b3edd63c81822c63e93e4a930420ff6d857e9eb1355e0963d1',
 'README.md':'17b0aedf91b58ac64578821f596a7fbe158a2becc40bc0c9c904998984ceae79'}
NODE_SHA='bc17c508ffeed0ec622934f9b7fa72f8e78da65350e63c3eceb56fa688aa5e12'
OUT.mkdir(exist_ok=False)
def digest(path):
 h=hashlib.sha256()
 with path.open('rb') as stream:
  for block in iter(lambda:stream.read(1024*1024),b''):h.update(block)
 return h.hexdigest()
def hashes():
 return {str(p.relative_to(ROOT)):{'bytes':p.stat().st_size,'sha256':digest(p)}
  for p in [ROOT/'experiments/visual-descriptor-recovery'/name for name in EXPECTED]}
def events():return Path('/sys/fs/cgroup/memory.events').read_text()
def identity(pid):
 try:
  stat=Path('/proc/'+str(pid)+'/stat').read_text().rsplit(')',1)[1].split()
  return {'pid':pid,'start_ticks':int(stat[19]),'process_group':int(stat[2])}
 except (OSError,ValueError,IndexError):return {'pid':pid,'identity':'unknown'}
pre=hashes()
if any(pre['experiments/visual-descriptor-recovery/'+name]['sha256']!=sha for name,sha in EXPECTED.items()):raise RuntimeError('source-pre-guard')
node_pre=digest(NODE)
if node_pre!=NODE_SHA:raise RuntimeError('node-pre-guard')
before_events=events()
argv=[str(NODE),'--max-old-space-size=64','--test-isolation=none','--test','experiments/visual-descriptor-recovery/matcher.test.mjs']
start=time.monotonic()
p=subprocess.Popen(argv,cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=True)
child_identity=identity(p.pid)
timed_out=False
try:stdout,stderr=p.communicate(timeout=25)
except subprocess.TimeoutExpired:
 timed_out=True;os.killpg(p.pid,signal.SIGKILL);stdout,stderr=p.communicate()
elapsed=time.monotonic()-start
try:os.killpg(p.pid,0);group_absent=False
except ProcessLookupError:group_absent=True
if not group_absent:
 os.killpg(p.pid,signal.SIGKILL)
post=hashes();node_post=digest(NODE)
version=subprocess.check_output([str(NODE),'--version'],text=True).strip()
max_child=resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
max_parent=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
own_upper=(max_child+max_parent)*1024
after_events=events()
passed=(p.returncode==0 and not timed_out and pre==post and node_pre==node_post and group_absent
 and own_upper<=128*1024*1024 and before_events==after_events)
(OUT/'stdout.txt').write_bytes(stdout);(OUT/'stderr.txt').write_bytes(stderr)
proof={'schema':'walkthu-authored-descriptor-match-check/v2','status':'pass' if passed else 'failed',
 'base_commit':'ba12f2fadcabbb644d38a45871e3e94d1c10ca10','supervisor_sha256':digest(Path(__file__)),
 'argv':argv,'node_version':version,'node_sha256_pre':node_pre,'node_sha256_post':node_post,
 'inputs':pre,'post_inputs_equal':pre==post,'child_identity':child_identity,'child_returncode':p.returncode,
 'child_elapsed_seconds':elapsed,'child_timed_out':timed_out,'child_process_group_absent_after_wait':group_absent,
 'maximum_child_rss_kib':max_child,'maximum_supervisor_rss_kib':max_parent,
 'conservative_own_rss_upper_bytes':own_upper,'memory_events_before':before_events,'memory_events_after':after_events,
 'stdout_sha256':hashlib.sha256(stdout).hexdigest(),'stderr_sha256':hashlib.sha256(stderr).hexdigest(),
 'limits':{'test_timeout_seconds':25,'node_heap_mib':64,'admission_own_mib':128,'admission_other_mib':6144},
 'evidence_limits':['Authored descriptor bytes only; no images, geometry, positions, phone or device runtime.',
 'Node24.19.0 with test-isolation=none executes the actual ESM module and node:test suite in one process.',
 'Own RSS upper bound sums supervisor high-water and maximum child high-water; it is conservative, not simultaneous sampled RSS.',
 'The child RSS high-water includes the short node --version helper as well as the test process.',
 'Node heap limit is not an RSS limit. Workspace processes and future deployments are not qualified.',
 'Full app verify and lint were not executed by this isolated standard-library experiment.',
 'Original attempt19tests passed but its post-test whole-binary hash exceeded the128MiB supervisor budget; original evidence retained.']}
(OUT/'proof.json').write_text(json.dumps(proof,indent=2)+'\n')
print(stdout.decode());print(json.dumps(proof,indent=2))
raise SystemExit(0 if passed else 1)
