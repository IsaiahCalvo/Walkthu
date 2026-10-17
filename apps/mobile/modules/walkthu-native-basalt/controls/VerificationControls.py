#!/usr/bin/env python3
"""Authored clocks/inputs exercising the production verifier; no dataset/proc/tool launch."""
import importlib.util,pathlib,unittest
p=pathlib.Path(__file__).resolve().parents[1]/'api-check/verification.py'
s=importlib.util.spec_from_file_location('native_verification',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
class Verification(unittest.TestCase):
 def test_every_pin_preserved_while_scans_sampled(self):
  clock=[0.];seen=[];samples=[]
  def check(i):seen.append(i);clock[0]+=.01
  m.verify_inputs(range(2054),check,lambda:None,lambda:samples.append(clock[0]),lambda:clock[0])
  self.assertEqual(seen,list(range(2054)));self.assertGreater(len(samples),40);self.assertLess(len(samples),44);self.assertEqual(samples[0],0.);self.assertEqual(samples[-1],clock[0])
 def test_budget_checked_after_each_input_not_only_sampling(self):
  clock=[0.];seen=[]
  def check(i):seen.append(i);clock[0]+=.1
  def budget():
   if clock[0]>=.3:raise RuntimeError('work-cap')
  with self.assertRaisesRegex(RuntimeError,'work-cap'):m.verify_inputs(range(2054),check,budget,lambda:None,lambda:clock[0])
  self.assertEqual(seen,[0,1,2])
 def test_post_verification_resource_failure_is_mandatory(self):
  scans=[]
  def observe():
   scans.append(1)
   if len(scans)==2:raise RuntimeError('resource-guard')
  with self.assertRaisesRegex(RuntimeError,'resource-guard'):m.verify_inputs([1,2],lambda _:None,lambda:None,observe,lambda:0.)
  self.assertEqual(len(scans),2)
 def test_long_read_observed_immediately_afterward(self):
  clock=[0.];seen=[];scans=[]
  def check(i):seen.append(i);clock[0]+=1.
  def observe():
   scans.append(clock[0])
   if clock[0]>=1.:raise RuntimeError('resource-guard')
  with self.assertRaisesRegex(RuntimeError,'resource-guard'):m.verify_inputs([1,2],check,lambda:None,observe,lambda:clock[0])
  self.assertEqual(seen,[1]);self.assertEqual(scans,[0.,1.])
if __name__=='__main__':unittest.main()
