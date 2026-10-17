# SPDX-License-Identifier: MIT
# Two independent pool fault controls. No browser/module execution.
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import sys,unittest
sys.path.insert(0,'/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health/continuity')
from resource_watch import ResourceWatch,ResourceLimitError
from pool_guard import RESERVE,OUTPUT_CAP,TEMP_CAP,sample_tmp_pool,require_workspace_forecast

class PoolFaultControls(unittest.TestCase):
 def test_tmp_shortage_fails_even_when_output_pool_forecast_fits(self):
  require_workspace_forecast(1024*1024**2,OUTPUT_CAP,TEMP_CAP)
  receipt={}
  def tmp_only(path):
   self.assertEqual(path,'/tmp');return SimpleNamespace(f_bavail=RESERVE-1,f_frsize=1)
  with self.assertRaisesRegex(AssertionError,'tmp512-reserve'):
   sample_tmp_pool(receipt,tmp_only)
  self.assertEqual(receipt['minimum_tmp_free_bytes'],RESERVE-1)
 def test_original_output_reserve_fails_even_when_tmp_is_ample(self):
  def tmp_only(path):
   self.assertEqual(path,'/tmp');return SimpleNamespace(f_bavail=RESERVE*2,f_frsize=1)
  sample_tmp_pool({},tmp_only)
  with TemporaryDirectory()as folder:
   value={'anon':1,'shmem':1,'kernel':1,'memory_current':3,'disk_free':RESERVE-1,'oom':{'oom':0,'oom_kill':0,'oom_group_kill':0}}
   watch=ResourceWatch(Path(folder),reader=lambda:value)
   with self.assertRaisesRegex(ResourceLimitError,'disk-reserve'):watch.sample('authored-output-pool-shortage')
if __name__=='__main__':unittest.main()
