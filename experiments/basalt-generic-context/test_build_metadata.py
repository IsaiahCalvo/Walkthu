"""MIT. Authored pre-compiler namespace/dependency controls, no compiler calls."""
from pathlib import Path
import tempfile,unittest
from plan_build import sha,known_dependency_set
from build import parse_dep
class MetadataControls(unittest.TestCase):
 def test_unknown_header_rejected_before_compile(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'blocked_range.h';p.write_text('authored')
   with self.assertRaisesRegex(ValueError,'unadmitted-precompile-dependency'):known_dependency_set([str(p)],{})
 def test_canonical_alias_and_escaped_paths(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'header with space.h';p.write_text('authored');alias=Path(d)/'alias.h';alias.symlink_to(p)
   dep=Path(d)/'out.d';dep.write_text('object.o: '+str(p).replace(' ','\\ ')+' \\\n'+str(alias)+'\n')
   self.assertEqual(known_dependency_set(parse_dep(dep),{str(p):sha(p)}),{str(p):sha(p)})
 def test_known_header_drift_rejected(self):
  with tempfile.TemporaryDirectory()as d:
   p=Path(d)/'header.h';p.write_text('before');known={str(p):sha(p)};p.write_text('after')
   with self.assertRaisesRegex(ValueError,'precompile-dependency-drift'):known_dependency_set([str(p)],known)
if __name__=='__main__':unittest.main()
