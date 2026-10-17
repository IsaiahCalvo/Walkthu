#!/usr/bin/env python3
"""Authored runner negatives; no subprocess, JVM, SDK, artifacts or Android access."""
import ast,importlib.util,sys,types,unittest
from pathlib import Path
HERE=Path(__file__).resolve().parent
RUNNER=HERE.parents[1]/'apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py'
sys.path.insert(0,str(RUNNER.parent))
spec=importlib.util.spec_from_file_location('bounded_model_runner',RUNNER)
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
class Controls(unittest.TestCase):
 def test_plan_output_cap(self):
  self.assertEqual(runner.output_cap({'output_cap_bytes':4194304}),4194304)
  self.assertEqual(runner.output_cap({'output_cap_bytes':16777216}),16777216)
  for bad in (True,0,-1,16777217,4194304.0,'4194304'):
   with self.assertRaises(ValueError):runner.output_cap({'output_cap_bytes':bad})
 def test_environment(self):
  inherited={key:'private-inherited-value' for key in runner.JAVA_ENV_FLAGS}
  inherited.update(PATH='/example/bin',TMPDIR='/tmp',TMP='/tmp',TEMP='/tmp')
  env,removed=runner.child_environment(inherited,Path('/workspace/owned/tmp'))
  self.assertEqual(removed,sorted(runner.JAVA_ENV_FLAGS))
  self.assertFalse(set(env)&set(runner.JAVA_ENV_FLAGS))
  self.assertEqual(env['PATH'],'/example/bin')
  for key in ('TMPDIR','TMP','TEMP'):self.assertEqual(env[key],'/workspace/owned/tmp')
  self.assertEqual(env['PYTHONDONTWRITEBYTECODE'],'1')
  self.assertEqual(inherited['TMPDIR'],'/tmp')
 def test_java_temporary_flags(self):
  root=Path('/workspace/owned/tmp')
  for exe,prefix in (('java','-D'),('javac','-J-D')):
   original=['/cached/bin/'+exe,'-Xmx64m','Main']
   actual=runner.temporary_argv(original,root)
   self.assertEqual(actual,[original[0],prefix+'java.io.tmpdir='+str(root),*original[1:]])
   self.assertEqual(len(original),3)
  self.assertEqual(runner.temporary_argv(['/cached/python','-B','source.py'],root),['/cached/python','-B','source.py'])
  for flag in ('-Djava.io.tmpdir=/tmp','-J-Djava.io.tmpdir=/tmp'):
   with self.assertRaises(ValueError):runner.temporary_argv(['/cached/java',flag],root)
 def test_terminal_late_zero_retains_facts(self):
  usage=types.SimpleNamespace(ru_maxrss=17,ru_utime=.1,ru_stime=.2)
  for elapsed in (90.0,90.25,float('inf'),float('nan'),-1):
   phase={'label':'compile','pid':123,'group':123,'status':'started'}
   with self.assertRaises(RuntimeError):runner.finish_phase(phase,0,elapsed,90,usage)
   self.assertEqual(phase['exit_code'],0);self.assertEqual(phase['pid'],123)
   self.assertEqual(phase['group'],123);self.assertEqual(phase['status'],'failed')
   self.assertEqual(phase['wait4_maxrss_kib'],17)
  phase={'label':'compile'};runner.finish_phase(phase,0,89.999,90,usage)
  self.assertEqual(phase['status'],'passed')
  phase={'label':'compile'}
  with self.assertRaises(RuntimeError):runner.finish_phase(phase,1,1,90,usage)
  self.assertEqual(phase['exit_code'],1);self.assertEqual(phase['status'],'failed')
 def test_actual_source_boundary_and_output_wiring(self):
  tree=ast.parse(RUNNER.read_text());main=next(n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name=='main')
  launch=next(n for n in ast.walk(main)if isinstance(n,ast.Assign)and isinstance(n.value,ast.Call)and isinstance(n.value.func,ast.Attribute)and n.value.func.attr=='Popen')
  container=next(n for n in ast.walk(main)if isinstance(n,(ast.With,ast.Try))and launch in n.body)
  prior=container.body[container.body.index(launch)-1]
  self.assertIsInstance(prior,ast.Assign);self.assertEqual(ast.unparse(prior),'t = time.monotonic()')
  source=ast.unparse(main)
  self.assertIn('> cap_bytes',source);self.assertNotIn('> 16 * 1024 ** 2',source)
  self.assertIn('env=env',source);self.assertIn('finish_phase(phase, code, time.monotonic() - t, command[',source)
if __name__=='__main__':unittest.main()
