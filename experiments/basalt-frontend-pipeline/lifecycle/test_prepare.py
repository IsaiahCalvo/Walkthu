import unittest
from pathlib import Path
import prepare
class Source(unittest.TestCase):
 def test_reactor_only_lifecycle_delta(self):
  original=prepare.ORIGINAL.read_text();out=prepare.reactor(original)
  self.assertEqual(out,(prepare.HERE/'reactor.cpp').read_text());self.assertNotIn('current->everSupported && !enough',out)
  for line in ['if (!finite || !clock || current->maximumConsumedGap > 20000000) current->diagnosticLost = true;','{"support_lost", support.lost || current->diagnosticLost}', '"source-failure-reset-required"']:
   self.assertIn(line,out)
 def test_provider_exact_mechanical_pin_and_contract(self):
  out=prepare.provider(prepare.LEAF.read_text(),'a'*64)
  self.assertIn('currentSupport >= 30 && persistentSupport >= 30 && area >= 0.05',out)
  self.assertIn('if (everConditional) return lose(reason);',out)
  self.assertIn('flag(d, "support_lost", false)',out)
 def test_host_exact_binary_derivation(self):self.assertEqual(prepare.binary_host(prepare.HOST.read_text()),(prepare.HERE/'host-binary.js').read_text())
 def test_import_actual_controller_from_subfolder(self):
  import importlib.util,sys
  sys.path.insert(0,str(prepare.HERE.parent))
  spec=importlib.util.spec_from_file_location("authored_import_probe",prepare.HERE.parent/"run.py");value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value)
  self.assertEqual(value.COUNTS["nominal"],201)
 def test_reject_wrong_boundaries(self):
  for fn in [prepare.reactor,prepare.binary_host]:
   with self.assertRaises((ValueError,IndexError)):fn('')
if __name__=='__main__':unittest.main()
