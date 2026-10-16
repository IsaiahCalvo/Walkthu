import json,tempfile,unittest
from pathlib import Path
from replay import mark_pending,targets,rows


class RuntimeHarnessTests(unittest.TestCase):
 def test_new_attempt_overwrites_stale_success_with_pending(self):
  with tempfile.TemporaryDirectory()as directory:
   here=Path(directory);(here/'results').mkdir();(here/'results/replay.json').write_text('{"execution_integrity_ok":true}')
   mark_pending(here,'new-run');result=json.loads((here/'results/replay.json').read_text())
   self.assertFalse(result['execution_integrity_ok']);self.assertEqual(result['run_id'],'new-run');self.assertEqual(result['status'],'pending')
 def test_causal_decimation_retains_source_times_and_prefix(self):
  with tempfile.TemporaryDirectory()as directory:
   path=Path(directory)/'data.csv';path.write_text('#timestamp,file\n'+''.join(f'{t},{t}.png\n'for t in range(0,10_000_000_000,50_000_000)))
   source,selected=targets(path,'lowres','nominal');self.assertEqual(len(source),200);self.assertEqual(selected,list(range(0,10_000_000_000,150_000_000)))
   source,selected=targets(path,'mono','empty');self.assertEqual(len(selected),121)
 def test_partial_output_keeps_complete_rows_and_malformed_count(self):
  with tempfile.TemporaryDirectory()as directory:
   path=Path(directory)/'output';path.write_text('{"finite":false}\n{"target_ns":')
   result,malformed=rows(path);self.assertEqual(len(result),1);self.assertEqual(malformed,1)


if __name__=='__main__':unittest.main()
