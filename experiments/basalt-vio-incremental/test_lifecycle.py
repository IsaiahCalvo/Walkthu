"""Original MIT actual CLI failure retention; no compiler/candidate execution."""
import ast,json,subprocess,sys,tempfile,unittest
from pathlib import Path
class LifecycleTests(unittest.TestCase):
 def test_cli_selection_is_captured_before_command_argument_lists(self):
  tree=ast.parse(Path(__file__).with_name('replay.py').read_text())
  main=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='main')
  reads=[node.lineno for node in ast.walk(main) if isinstance(node,ast.Attribute) and isinstance(node.value,ast.Name) and node.value.id=='args' and node.attr=='only']
  list_writes=[node.lineno for node in ast.walk(main) if isinstance(node,ast.Assign) and any(isinstance(target,ast.Name) and target.id=='args' for target in node.targets) and not isinstance(node.value,ast.Call)]
  self.assertEqual(len(reads),1);self.assertTrue(list_writes);self.assertLess(reads[0],min(list_writes))

 def test_replay_preflight_retains_all_unexecuted_queries_and_prior_success(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);path=root/'execution.json';path.write_text(json.dumps({'passed':True,'run_id':'authored-prior'}))
   command=[sys.executable,str(Path(__file__).with_name('replay.py')),'--cache',folder,'--external',folder,'--batch-external',folder]
   process=subprocess.run(command,capture_output=True,text=True,timeout=10)
   self.assertNotEqual(process.returncode,0);first=json.loads(path.read_text())
   self.assertIs(first['passed'],False);self.assertEqual(first['phase'],'failed');self.assertIn('error',first)
   self.assertEqual(len(first['cases']),10);self.assertEqual(sum(x['expected_queries'] for x in first['cases'].values()),1090)
   self.assertTrue(all(x['phase']=='not-executed' for x in first['cases'].values()))
   self.assertEqual(len(first['controls']),15);self.assertIs(first['previous_runs'][0]['passed'],True)
   again=subprocess.run(command,capture_output=True,text=True,timeout=10);self.assertNotEqual(again.returncode,0)
   self.assertNotEqual(json.loads(path.read_text())['run_id'],first['run_id'])
 def test_build_invalid_budget_records_failed_preflight_and_nonzero(self):
  with tempfile.TemporaryDirectory() as folder:
   root=Path(folder);(root/'budget-origin.json').write_text(json.dumps({'budget_s':900,'first_start_epoch_s':1,'deadline_epoch_s':901}))
   command=[sys.executable,str(Path(__file__).with_name('build.py')),'--cache',folder,'--external',folder,'--batch-external',folder,'--sdk',folder]
   process=subprocess.run(command,capture_output=True,text=True,timeout=10)
   self.assertNotEqual(process.returncode,0);state=json.loads((root/'build.json').read_text())
   self.assertIs(state['completed'],False);self.assertEqual(state['phase'],'failed-budget-preflight');self.assertIn('error',state)
if __name__=='__main__':unittest.main()
