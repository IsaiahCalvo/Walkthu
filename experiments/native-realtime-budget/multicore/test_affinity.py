# SPDX-License-Identifier: MIT
import unittest,tempfile,pathlib,json,hashlib,os,sys
from affinity import AffinityWatch,AffinityError,assert_affinity,proc_record,parse_cpuset

class AffinityControls(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.folder=pathlib.Path(self.tmp.name);self.proc=self.folder/'proc';self.proc.mkdir();self.cgroup=self.folder/'cgroup';self.cgroup.mkdir();(self.cgroup/'cpu.max').write_text('800000 200000');(self.cgroup/'cpuset.cpus.effective').write_text('0-4');self.masks={};self.add(10,100,[10]);self.add(20,200,[20,21],10);self.add(99,900,[99]);self.masks[99]={8}
 def stat(self,path,pid,start,parent):
  fields=['S',str(parent)]+['0']*17+[str(start)];path.write_text(str(pid)+' (owned fixture) '+' '.join(fields))
 def add(self,pid,start,tasks,parent=0):
  p=self.proc/str(pid);p.mkdir(exist_ok=True);self.stat(p/'stat',pid,start,parent)
  if not(p/'exe').exists():(p/'exe').symlink_to(pathlib.Path(sys.executable).resolve())
  for tid in tasks:
   t=p/'task'/str(tid);t.mkdir(parents=True,exist_ok=True);self.stat(t/'stat',tid,start+tid,parent);self.masks[tid]={3,4}if pid==10 else{0,1,2}
 def watch(self,affinity=None):return AffinityWatch(self.folder,[3,4],[0,1,2,3,4],'800000 200000',root=10,proc=self.proc,cgroup=self.cgroup,affinity=affinity or(lambda tid:self.masks[tid]))
 def rows(self):return[json.loads(x)for x in(self.folder/'affinity-observations.jsonl').read_text().splitlines()]
 def test_owned_only_masks_can_differ_inside_actual_cpuset(self):
  w=self.watch();w.sample('pre');self.assertEqual({x['tid']for x in self.rows()},{10,20,21});self.assertEqual(w.summary['observed_masks'],[[0,1,2],[3,4]]);self.assertNotIn(99,w.identities)
 def test_offender_persisted_before_out_of_cpuset_rejection(self):
  self.masks[21]={6};w=self.watch()
  with self.assertRaisesRegex(AffinityError,'outside-resource-envelope'):w.sample('pre')
  x=self.rows()[-1];self.assertEqual(x['tid'],21);self.assertEqual(x['pid'],20);self.assertEqual(x['task_start_ticks'],221);self.assertEqual(x['affinity'],[6]);self.assertIn('sched_getaffinity',x['read_method'])
 def test_supervisor_mismatch_persisted_despite_child_mask_allowed(self):
  self.masks[10]={0,1,2};w=self.watch()
  with self.assertRaises(AffinityError):w.sample('pre')
  self.assertEqual(self.rows()[-1]['role'],'supervisor');self.assertEqual(self.rows()[-1]['affinity'],[0,1,2])
 def test_post_cleanup_supervisor_mismatch_fails(self):
  w=self.watch();w.sample('pre');self.masks[10]={3}
  with self.assertRaises(AffinityError):w.sample('after-owned-cleanup')
 def test_process_reuse_preserves_new_observation_then_fails(self):
  w=self.watch();w.sample('pre');self.add(20,201,[20,21],10)
  with self.assertRaisesRegex(AffinityError,'reused'):w.sample('running')
  self.assertEqual(self.rows()[-1]['start_ticks'],201)
 def test_task_reuse_preserves_new_observation_then_fails(self):
  w=self.watch();w.sample('pre');self.stat(self.proc/'20/task/21/stat',21,999,10)
  with self.assertRaisesRegex(AffinityError,'task-identity-reused'):w.sample('running')
  self.assertEqual(self.rows()[-1]['task_start_ticks'],999)
 def test_unknown_task_identity_is_persisted_and_fatal(self):
  (self.proc/'20/task/21/stat').unlink();w=self.watch()
  with self.assertRaisesRegex(AffinityError,'unavailable'):w.sample('pre')
  self.assertIsNone(self.rows()[-1]['task_start_ticks'])
 def test_unreadable_task_affinity_is_persisted_and_fatal(self):
  def race(tid):
   if tid==21:raise ProcessLookupError()
   return self.masks[tid]
  w=self.watch(race)
  with self.assertRaisesRegex(AffinityError,'unavailable'):w.sample('pre')
  self.assertIsNone(self.rows()[-1]['affinity']);self.assertEqual(self.rows()[-1]['affinity_error'],'ProcessLookupError')
 def test_ended_child_remains_unobserved_not_assigned_affinity(self):
  w=self.watch();w.sample('pre');(self.proc/'20/stat').unlink();count=len(self.rows());w.sample('after');self.assertEqual({x['tid']for x in self.rows()[count:]},{10})
 def test_missing_current_supervisor_cannot_reuse_cached_identity(self):
  w=self.watch();w.sample('pre');(self.proc/'10/stat').unlink()
  with self.assertRaisesRegex(AffinityError,'supervisor-affinity-unobserved'):w.sample('post')
 def test_optional_children_absence_has_explicit_fallback(self):
  w=self.watch();w.sample('pre');self.assertEqual(w.summary['children_file_state'],'unsupported');self.assertEqual(w.summary['traversal_method'],'bounded-proc-stat-ppid-index')
 def test_actual_cgroup_drift_is_fatal(self):
  w=self.watch();w.sample('pre');(self.cgroup/'cpu.max').write_text('max 200000')
  with self.assertRaisesRegex(AffinityError,'cgroup-resource-envelope-changed'):w.sample('post')
 def test_initial_direct_runner_owner_executable_and_inheritance(self):
  self.masks[20]={3,4};w=self.watch();w.bind_runner(20,sys.executable);self.assertEqual(w.summary['runner_inheritance']['inherited_affinity'],[3,4]);self.assertEqual(w.summary['quota_CPUs'],4);self.assertFalse(w.summary['exclusive_core_claim'])
 def test_initial_runner_bad_inheritance_fails_with_record(self):
  w=self.watch()
  with self.assertRaises(AffinityError):w.bind_runner(20,sys.executable)
  self.assertEqual(self.rows()[-1]['affinity'],[0,1,2])
 def test_initial_runner_wrong_executable_fails_with_observation(self):
  self.masks[20]={3,4};w=self.watch()
  with self.assertRaisesRegex(AffinityError,'runner-owner-or-executable'):w.bind_runner(20,'/missing/foreign-node')
  self.assertEqual(self.rows()[-1]['pid'],20)
 def test_initial_runner_foreign_owner_fails(self):
  self.masks[99]={3,4};w=self.watch()
  with self.assertRaisesRegex(AffinityError,'runner-owner-or-executable'):w.bind_runner(99,sys.executable)
  self.assertEqual(self.rows()[-1]['pid'],99)
 def test_cpuset_parser_and_exact_assertion(self):
  self.assertEqual(parse_cpuset('0-2,3,4'),[0,1,2,3,4]);assert_affinity([2,0,1],[0,1,2,3,4])
  for s in ['','2-1','0-999999','a']:
   with self.assertRaises(AffinityError):parse_cpuset(s)
  with self.assertRaises(AffinityError):assert_affinity([3],[3,4],exact=True)
 def test_real_current_proc_metadata_and_kernel_mask(self):
  pid=os.getpid();r=proc_record(pid);self.assertEqual(r['ppid'],os.getppid());self.assertGreater(r['start_ticks'],0);task=proc_record(pid,pathlib.Path('/proc')/str(pid)/'task');self.assertEqual(task['start_ticks'],r['start_ticks']);actual=os.sched_getaffinity(pid);self.assertTrue(actual);allowed=parse_cpuset(pathlib.Path('/sys/fs/cgroup/cpuset.cpus.effective').read_text());assert_affinity(actual,allowed)
 def test_supervisor_reverses_exactly_to_original(self):
  f=pathlib.Path(__file__).parent;old=(f.parent/'supervise.py').read_text();self.assertEqual(hashlib.sha256(old.encode()).hexdigest(),'49e32e356d48005fd7e350de0a3ce0c99e2320c32a0ad858c0d2581a24dc1462');new=(f/'supervise.py').read_text()
  new=new.replace("sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent))\nfrom process_limits import apply_child_limits\nfrom affinity import AffinityWatch","from process_limits import apply_child_limits").replace('child=None;watch=None;affinity_watch=None;r=','child=None;watch=None;r=').replace(' affinity_watch.sample(stage)\n row=watch.sample(stage);',' row=watch.sample(stage);')
  new=new.replace("watch=ResourceWatch(out);affinity_watch=AffinityWatch(out,plan['declared_affinity'],plan['allowed_task_affinity'],plan['cgroup_cpu_max']);row=sample('preflight')","watch=ResourceWatch(out);row=sample('preflight')").replace("+plan['additional_reservation_bytes']+plan['minor_reservation_bytes']<=15*1024**3","+plan['additional_reservation_bytes']<=15*1024**3").replace(";affinity_watch.bind_runner(child.pid,plan['command'][0])",'')
  start=new.index(' if affinity_watch:\n');end=new.index(" try:r['source_after']",start);new=new[:start]+" r['remaining_owned']=cleanup(child)\n"+new[end:];self.assertEqual(new,old)
if __name__=='__main__':unittest.main()
