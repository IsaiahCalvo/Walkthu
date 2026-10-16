"""MIT. Authored mutation/lexical-projection controls, not saved-data evidence."""
import json,unittest
from project import phase,fields,skip,summarize
class Controls(unittest.TestCase):
 def key(self,i=1):return{'camera':0,'id':i,'status':'finite-residual','associated':True,'stored_current':True,'host_source_ns':'1','host_camera':0,'host_kind':2}
 def p(self,pre,post):return{'index':156,'geometryMetadata':{},'phases':{'pre':{'keys':pre},'post':{'keys':post}},'graph':{}}
 def test_same_set_counts_stays_exact(self):self.assertFalse(summarize(self.p([self.key()],[self.key()]))['prePostOlderSetGateWouldReturnUnknown'])
 def test_legitimate_hosted_landmark_removal_is_not_immutable_image_change(self):
  a=self.key();b={**a,'associated':False,'stored_current':False,'host_kind':0,'host_source_ns':None,'host_camera':None,'status':'unassociated'};s=summarize(self.p([a],[b]));self.assertTrue(s['prePostOlderSetGateWouldReturnUnknown']);self.assertEqual(s['currentInputKeys'],1);self.assertEqual(s['lostOlderCount'],1)
 def test_gained_association_changes_set(self):
  b=self.key();a={**b,'associated':False,'stored_current':False,'host_kind':0};self.assertEqual(summarize(self.p([a],[b]))['gainedOlderCount'],1)
 def test_same_id_changed_host_retains_separate_failure(self):
  a=self.key();b={**a,'host_source_ns':'2'};self.assertEqual(summarize(self.p([a],[b]))['commonHostIdentityChanges'],1)
 def test_dropped_input_key_rejected(self):
  with self.assertRaisesRegex(ValueError,'same-input'):summarize(self.p([self.key()],[]))
 def test_pose_and_residual_tokens_never_decoded(self):
  raw='{"keys":[{"camera":0,"id":1,"status":"finite-residual","associated":true,"stored_current":true,"host_source_ns":"1","host_camera":0,"host_kind":2,"norm_px":NaN,"position":[BAD,TOKENS]}],"pose":[BAD]}';p=phase(raw);self.assertEqual(p['keys'][0],self.key());self.assertNotIn('norm_px',p['keys'][0])
 def test_skip_escaped_brackets(self):
  s='["}\\\"[",{"x":[1,2]}]';self.assertEqual(skip(s,0),len(s))
 def test_duplicate_metadata_field_refused(self):
  with self.assertRaisesRegex(ValueError,'duplicate'):fields('{"a":1,"a":2}')
if __name__=='__main__':unittest.main()
