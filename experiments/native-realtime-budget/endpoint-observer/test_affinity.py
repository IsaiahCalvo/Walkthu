# SPDX-License-Identifier: MIT
import unittest,tempfile,pathlib,json,os,sys,hashlib
from unittest.mock import patch
from affinity import AffinityWatch,AffinityError,base
class EndpointControls(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.folder=pathlib.Path(self.tmp.name);self.proc=self.folder/'proc';self.proc.mkdir();self.cg=self.folder/'cg';self.cg.mkdir();(self.cg/'cpu.max').write_text('800000 200000');(self.cg/'cpuset.cpus.effective').write_text('0-4');self.masks={};self.add(10,100,[10]);self.add(20,200,[20,21],10)
 def add(self,pid,start,tasks,parent=0):
  p=self.proc/str(pid);p.mkdir(exist_ok=True);(p/'exe').symlink_to(pathlib.Path(sys.executable).resolve())
  def stat(f,tid,stamp):f.write_text(str(tid)+' (owned fixture) '+' '.join(['S',str(parent)]+['0']*17+[str(stamp)]))
  stat(p/'stat',pid,start)
  for tid in tasks:
   t=p/'task'/str(tid);t.mkdir(parents=True);stat(t/'stat',tid,start+tid);self.masks[tid]={3,4}
 def watch(self,getter=None):return AffinityWatch(self.folder,[3,4],[0,1,2,3,4],'800000 200000',root=10,proc=self.proc,cgroup=self.cg,affinity=getter or(lambda tid:self.masks[tid]))
 def rows(self):return[json.loads(x)for x in(self.folder/'affinity-observations.jsonl').read_text().splitlines()]
 def test_healthy_running_avoids_proc_identity_exe_and_appends(self):
  w=self.watch();w.sample('preflight');w.bind_runner(20,sys.executable);n=len(self.rows())
  with patch.object(base,'proc_record',side_effect=AssertionError('no healthy running proc read')),patch('os.readlink',side_effect=AssertionError('no healthy running exe read')),patch.object(w,'append',side_effect=AssertionError('no healthy running writes')):
   a=w.sample('running');w.sample('running')
  self.assertEqual(a['running_child_task_affinity'],'UNOBSERVED');self.assertEqual(len(self.rows()),n);self.assertEqual(w.summary['running_resource_checks'],2);self.assertEqual(w.summary['healthy_running_proc_scans'],0)
 def test_running_child_is_explicitly_unobserved_then_endpoint_guard_still_fails(self):
  w=self.watch();w.sample('preflight');self.masks[21]={6};n=len(self.rows());w.sample('running');self.assertEqual(len(self.rows()),n)
  with self.assertRaises(AffinityError):w.sample('before-owned-cleanup')
  self.assertEqual(self.rows()[-1]['tid'],21);self.assertEqual(self.rows()[-1]['affinity'],[6])
 def test_running_supervisor_offender_is_persisted_before_failure(self):
  w=self.watch();w.sample('preflight');self.masks[10]={0,1}
  with self.assertRaisesRegex(AffinityError,'supervisor-affinity-mismatch'):w.sample('running')
  row=self.rows()[-1];self.assertEqual(row['pid'],10);self.assertEqual(row['start_ticks'],100);self.assertEqual(row['task_start_ticks'],110);self.assertEqual(row['affinity'],[0,1])
 def test_unknown_running_affinity_is_persisted_and_fatal(self):
  w=self.watch();w.sample('preflight')
  def missing(tid):raise ProcessLookupError()
  w.get_affinity=missing
  with self.assertRaisesRegex(AffinityError,'supervisor-affinity-unavailable'):w.sample('running')
  self.assertIsNone(self.rows()[-1]['affinity']);self.assertEqual(self.rows()[-1]['affinity_error'],'ProcessLookupError')
 def test_running_cgroup_drift_stays_fatal_with_record(self):
  w=self.watch();w.sample('preflight');(self.cg/'cpu.max').write_text('max 200000')
  with self.assertRaises(AffinityError):w.sample('running')
  self.assertEqual(self.rows()[-1]['fatal_guard'],'actual-cgroup-resource-envelope-unavailable-or-changed')
 def test_unknown_endpoint_identity_stays_fatal(self):
  w=self.watch();w.sample('preflight');(self.proc/'20/task/21/stat').unlink()
  with self.assertRaisesRegex(AffinityError,'identity-or-affinity-unavailable'):w.sample('after-owned-cleanup')
  self.assertIsNone(self.rows()[-1]['task_start_ticks'])
 def test_direct_runner_inheritance_and_owner_checks_unchanged(self):
  w=self.watch();self.masks[20]={0,1}
  with self.assertRaises(AffinityError):w.bind_runner(20,sys.executable)
  self.assertEqual(self.rows()[-1]['affinity'],[0,1])
 def test_final_supervisor_check_and_no_reset_of_evidence(self):
  w=self.watch();w.sample('preflight');w.sample('running');n=len(self.rows());self.masks[10]={3}
  with self.assertRaises(AffinityError):w.sample('after-owned-cleanup')
  self.assertGreater(len(self.rows()),n);self.assertEqual(w.summary['running_resource_checks'],1)
 def test_supervisor_is_byte_identical_to_reviewed_envelope(self):
  p=pathlib.Path(__file__).parent;self.assertEqual((p/'supervise.py').read_bytes(),(p.parent/'multicore/supervise.py').read_bytes());self.assertEqual(hashlib.sha256((p.parent/'multicore/affinity.py').read_bytes()).hexdigest(),json.loads((p/'source-derivation.json').read_text())['upstreamAffinity']['sha256'])
if __name__=='__main__':unittest.main()
