# SPDX-License-Identifier: MIT
import unittest,tempfile,pathlib,json,hashlib
from affinity import AffinityWatch,AffinityError,assert_affinity

class AffinityControls(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup);self.root=pathlib.Path(self.tmp.name);self.proc=self.root/'proc';self.proc.mkdir();self.masks={};self.add(10,100,{10:[20]});self.add(20,200,{20:[],21:[]});self.add(99,900,{99:[]})
 def add(self,pid,start,tasks):
  p=self.proc/str(pid);p.mkdir(exist_ok=True);fields=['S']+['0']*18+[str(start)];(p/'stat').write_text(str(pid)+' (owned fixture) '+' '.join(fields))
  for tid,children in tasks.items():
   t=p/'task'/str(tid);t.mkdir(parents=True,exist_ok=True);(t/'children').write_text(' '.join(map(str,children)));self.masks[tid]={1,3,4}
 def watch(self):return AffinityWatch(self.root,[1,3,4],root=10,proc=self.proc,affinity=lambda tid:self.masks[tid])
 def test_traverses_only_owned_children_including_threads(self):
  w=self.watch();r=w.sample('pre');self.assertEqual({x['tid']for x in r['owned_tasks']},{10,20,21});self.assertNotIn(99,w.identities);self.assertEqual(w.summary['task_observations'],3)
 def test_thread_subset_fails_strict_equality(self):
  self.masks[21]={3}
  with self.assertRaisesRegex(AffinityError,'observed-affinity'):self.watch().sample('pre')
 def test_foreign_expanded_affinity_fails(self):
  self.masks[20]={0,1,3,4}
  with self.assertRaises(AffinityError):self.watch().sample('running')
 def test_post_cleanup_supervisor_affinity_still_enforced(self):
  w=self.watch();w.sample('pre');self.masks[10]={3}
  with self.assertRaises(AffinityError):w.sample('after-owned-cleanup')
 def test_pid_reuse_rejected(self):
  w=self.watch();w.sample('pre');self.add(20,201,{20:[],21:[]})
  with self.assertRaisesRegex(AffinityError,'pid-reused'):w.sample('running')
 def test_disappeared_child_is_unobserved_not_invented(self):
  w=self.watch();w.sample('pre');(self.proc/'20'/'stat').unlink();r=w.sample('after');self.assertEqual(len(r['owned_tasks']),1);self.assertIn('unobserved',w.summary['sampling_limit'])
 def test_missing_supervisor_is_failure(self):
  (self.proc/'10'/'stat').unlink()
  with self.assertRaisesRegex(AffinityError,'supervisor-affinity-unobserved'):self.watch().sample('pre')
 def test_declared_variant_cannot_be_silently_changed(self):
  for cores in [[3],[0,1,3,4],[]]:
   with self.assertRaises(AffinityError):AffinityWatch(self.root,cores)
 def test_snapshot_contains_no_packet_or_cmdline(self):
  w=self.watch();w.sample('pre');d=json.loads((self.root/'affinity-samples.jsonl').read_text());self.assertEqual(set(d),{'ordinal','stage','declared','owned_tasks'});self.assertEqual(set(d['owned_tasks'][0]),{'pid','start_ticks','comm','tid','affinity'})
 def test_cpu_order_normalized_but_membership_exact(self):
  assert_affinity([4,1,3],[1,3,4])
  with self.assertRaises(AffinityError):assert_affinity([1,3],[1,3,4])
 def test_supervisor_reverses_exactly_to_prior(self):
  f=pathlib.Path(__file__).parent;old=(f.parent/'supervise.py').read_text();self.assertEqual(hashlib.sha256(old.encode()).hexdigest(),'49e32e356d48005fd7e350de0a3ce0c99e2320c32a0ad858c0d2581a24dc1462');new=(f/'supervise.py').read_text()
  new=new.replace("sys.path.insert(0,str(pathlib.Path(__file__).resolve().parent.parent))\nfrom process_limits import apply_child_limits\nfrom affinity import AffinityWatch","from process_limits import apply_child_limits")
  new=new.replace('child=None;watch=None;affinity_watch=None;r=','child=None;watch=None;r=')
  new=new.replace(' affinity_watch.sample(stage)\n row=watch.sample(stage);',' row=watch.sample(stage);')
  new=new.replace("watch=ResourceWatch(out);affinity_watch=AffinityWatch(out,plan['declared_affinity']);row=sample('preflight')","watch=ResourceWatch(out);row=sample('preflight')")
  new=new.replace("+plan['additional_reservation_bytes']+plan['minor_reservation_bytes']<=15*1024**3","+plan['additional_reservation_bytes']<=15*1024**3")
  start=new.index(' if affinity_watch:\n');end=new.index(" try:r['source_after']",start)
  new=new[:start]+" r['remaining_owned']=cleanup(child)\n"+new[end:]
  self.assertEqual(new,old)
if __name__=='__main__':unittest.main()
