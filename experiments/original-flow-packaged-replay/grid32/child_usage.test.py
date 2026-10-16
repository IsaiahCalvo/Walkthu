"""MIT. Authored mock-only controls, UNRUN at source freeze; no child/compiler."""
import types,unittest
from unittest.mock import patch
import child_usage as subject

class UsageControls(unittest.TestCase):
 def child(self):return types.SimpleNamespace(pid=123,returncode=None)
 def usage(self):return types.SimpleNamespace(ru_maxrss=512,ru_utime=.2,ru_stime=.1,ru_minflt=4,ru_majflt=0)
 def test_success_is_cached_without_second_reap(self):
  c=self.child()
  with patch.object(subject.os,'wait4',return_value=(123,0,self.usage()))as wait:
   first=subject.observe(c)
   self.assertIs(subject.finish_for_usage(c),first);self.assertEqual(wait.call_count,1)
   self.assertEqual(c.returncode,0);self.assertEqual(first['ru_maxrss'],512);self.assertEqual(first['ru_maxrss_units'],'Linux KiB')
 def test_late_observed_exit_is_still_timeout_and_usage_survives(self):
  c=self.child()
  with patch.object(subject.os,'wait4',return_value=(123,0,self.usage())),patch.object(subject.time,'monotonic',return_value=12):
   with self.assertRaises(TimeoutError):subject.wait_until(c,11)
  self.assertEqual(subject.finish_for_usage(c)['status'],'observed')
 def test_already_reaped_is_unknown_not_fabricated_rss(self):
  c=self.child()
  with patch.object(subject.os,'killpg'),patch.object(subject.os,'wait4',side_effect=ChildProcessError):value=subject.finish_for_usage(c)
  self.assertEqual(value['status'],'unknown-already-reaped');self.assertNotIn('ru_maxrss',value)
if __name__=='__main__':unittest.main()
