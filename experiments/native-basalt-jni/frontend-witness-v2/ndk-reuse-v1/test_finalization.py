"""MIT. Authored child-free failure injection; no build/compiler/kernel or synthetic success claim."""
import json,unittest
from build import finalize_build,PASSED
class FinalizationFailureControls(unittest.TestCase):
 def run_case(self,guard=lambda:None,sample=lambda force:None,save_failure=False,emit_failure=False,status=PASSED):
  result={'status':status};saved=[];terminals=[]
  def save():
   if save_failure:raise OSError('authored-publication-failure')
   saved.append(json.loads(json.dumps(result)))
  def emit(text):
   if emit_failure:raise OSError('authored-stdout-failure')
   terminals.append(json.loads(text))
  code=finalize_build(result,guard,sample,save,lambda:'a'*64,lambda:1.0,emit)
  return code,result,saved,terminals
 def test_final_source_guard_failure_is_nonzero(self):
  def guard():raise ValueError('authored-late-source-drift')
  code,result,saved,terminal=self.run_case(guard=guard);self.assertEqual(code,1);self.assertEqual(result['status'],'failed');self.assertFalse(saved[-1]['all_source_output_post_guard']);self.assertEqual(terminal[-1]['status'],'failed')
 def test_failed_existing_status_cannot_become_success(self):
  code,result,_,_=self.run_case(status='failed');self.assertEqual(code,1);self.assertEqual(result['status'],'failed')
 def test_receipt_publication_failure_is_nonzero(self):
  code,result,_,terminal=self.run_case(save_failure=True);self.assertEqual(code,1);self.assertEqual(result['publication_error'],'OSError');self.assertEqual(terminal,[])
 def test_post_publication_resource_failure_is_nonzero(self):
  calls=[]
  def sample(force):
   calls.append(force)
   if len(calls)==2:raise RuntimeError('authored-late-resource-failure')
  code,result,saved,_=self.run_case(sample=sample);self.assertEqual(code,1);self.assertEqual(saved[-1]['status'],'failed');self.assertIn('post_publication_error',result)
 def test_stdout_publication_failure_is_nonzero(self):
  code,result,saved,_=self.run_case(emit_failure=True);self.assertEqual(code,1);self.assertEqual(saved[-1]['status'],'failed');self.assertEqual(result['post_publication_error']['type'],'OSError')
if __name__=='__main__':unittest.main()
