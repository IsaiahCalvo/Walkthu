"""UNRUN new H9 donor adaptation controls; explicit small lease required."""
import importlib.util,tempfile,unittest,os,subprocess
from pathlib import Path
spec=importlib.util.spec_from_file_location('h9_source_donor',Path(__file__).with_name('source-donor.py'));source=importlib.util.module_from_spec(spec);spec.loader.exec_module(source)
class Donors(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='walkthu-h9-authored-donor-');self.base=Path(self.temp.name);self.canonical=self.base/'canonical';self.donor=self.base/'donor';self.target=self.base/'target';self.target.mkdir();self.relative='apps/web/src/authored.ts';self.a=self.canonical/self.relative;self.b=self.donor/self.relative
  for p in[self.a,self.b]:p.parent.mkdir(parents=True);p.write_bytes(b'authored immutable source\n')
  sha,blob=source.hashes(self.a);self.intended={'mode':'100644','kind':'blob','blob':blob};self.donors=[{'root':self.donor,'tree':{self.relative:self.intended}}]
 def tearDown(self):self.temp.cleanup()
 def choose(self):return source.choose_source(self.relative,self.intended,self.a,self.donors)
 def test_exact_donor_final_stats_and_modified_body_fallback(self):
  row=self.choose();self.assertTrue(row['hardlinked']);body=self.b.read_bytes();before=source.meta(self.b);record=source.populate_file(row,self.target);final=source.final_records([record])[0];self.assertEqual(final['finalTargetStat']['st_ino'],before['st_ino']);self.assertEqual(self.b.read_bytes(),body);self.assertEqual(final['finalSelectedStat']['st_nlink'],before['st_nlink']+1)
  self.b.write_bytes(b'modified donor\n');self.assertFalse(self.choose()['hardlinked'])
 def test_shared_inode_final_stats_follow_all_declared_links(self):
  other='apps/web/src/also-authored.ts';candidate=self.donor/other;canonical=self.canonical/other;os.link(self.b,candidate);canonical.write_bytes(self.a.read_bytes());self.donors[0]['tree'][other]=self.intended
  first=self.choose();second=source.choose_source(other,self.intended,canonical,self.donors);changes={};rows=[source.populate_file(first,self.target,changes),source.populate_file(second,self.target,changes)];final=source.final_records(rows);self.assertEqual(final[0]['finalSelectedStat'],final[1]['finalSelectedStat']);self.assertEqual(final[0]['finalTargetStat']['st_nlink'],self.b.stat().st_nlink)
 def test_no_checkout_body_before_exact_selection(self):
  def git(*args):return subprocess.check_output(['git',*args],cwd=self.canonical,text=True).strip()
  git('init','--quiet','--initial-branch=main');(self.canonical/'unselected.txt').write_text('authored excluded body');git('add','.');git('-c','user.name=AuthoredFixture','-c','user.email=fixture@example.invalid','commit','--quiet','-m','authored fixture');git('config','extensions.worktreeConfig','true');head=git('rev-parse','HEAD');root=self.base/'new-empty-index'
  source.initialize_empty_worktree(self.canonical,root,'qa-authored-h9',head,[self.relative],[self.relative]);self.assertFalse((root/self.relative).exists());self.assertFalse((root/'unselected.txt').exists());source.populate_file(self.choose(),root);self.assertTrue((root/self.relative).is_file());self.assertFalse((root/'unselected.txt').exists())
 def test_writable_config_and_host_never_link(self):
  for relative in source.WRITABLE:
   self.assertFalse(source.immutable_source(relative))
  row=self.choose();row['relative']='apps/web/next.config.ts'
  with self.assertRaises(AssertionError):source.populate_file(row,self.target)
  self.assertFalse((self.target/'apps').exists())
 def test_drift_refuses_before_mutation_and_missing_source_copies(self):
  row=self.choose();self.b.write_bytes(b'drifted after forecast\n')
  with self.assertRaises(AssertionError):source.populate_file(row,self.target)
  self.assertFalse((self.target/'apps').exists());self.b.unlink();row=self.choose();self.assertFalse(row['hardlinked']);final=source.final_records([source.populate_file(row,self.target)])[0];self.assertNotEqual(final['finalTargetStat']['st_ino'],self.a.stat().st_ino)
if __name__=='__main__':unittest.main()
