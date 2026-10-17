"""MIT. Eight pure admission controls against actual primary generic and wrapper helper."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import sys
import unittest

H=Path(__file__).resolve().parent
PRIMARY=Path('/workspace/scratch/indoor-runtime/apps/mobile/modules/walkthu-native-basalt/android/v2-check/run.py')
sys.path.insert(0,str(PRIMARY.parent))
spec=importlib.util.spec_from_file_location('actual_generic_output_cap_primary',PRIMARY)
primary=importlib.util.module_from_spec(spec);spec.loader.exec_module(primary)
sys.path.insert(0,str(H))
from research_cap import bind_research_output_cap,TOTAL,ROW,CASE
cap=bind_research_output_cap(primary.output_cap)

def valid():
    plan=json.loads((H/'cap-fixture905.json').read_text())
    plan['research_journal_caps']={'row_bytes':ROW,'case_bytes':CASE,'total_bytes':TOTAL}
    return plan

def sha(body):
    return hashlib.sha256(body).hexdigest()

class Controls(unittest.TestCase):
    def test_primary_generic_keeps_exact_original16MiB_ceiling(self):
        self.assertEqual(primary.output_cap({'output_cap_bytes':16*1024**2}),16*1024**2)
        with self.assertRaises(ValueError):primary.output_cap({'output_cap_bytes':TOTAL})
    def test_exact_declared_research64_is_admitted_without_mutation(self):
        plan=valid();before=copy.deepcopy(plan)
        self.assertEqual(cap(plan),TOTAL);self.assertEqual(plan,before)
    def test_other_schema_cannot_obtain_extended_envelope(self):
        plan=valid();plan['schema']='native-basalt-android-host-api-check/v1'
        with self.assertRaises(ValueError):cap(plan)
        plan['output_cap_bytes']=16*1024**2
        self.assertEqual(cap(plan),16*1024**2)
    def test_noninteger_boolean_missing_undersize_and_overflow_caps_refused(self):
        for value in [None,True,False,0,-1,16*1024**2,TOTAL-1,TOTAL+1,2**65,float(TOTAL),str(TOTAL),[],{}]:
            with self.subTest(value=repr(value)):
                plan=valid();plan['output_cap_bytes']=value
                with self.assertRaises(ValueError):cap(plan)
        plan=valid();del plan['output_cap_bytes']
        with self.assertRaises(ValueError):cap(plan)
    def test_foreign_receipt_and_wrong_or_boolean_total_refused(self):
        for field,value in [('receipt_schema','native-other'),('transactions',True),('transactions',904),('transactions',906),('transactions',2**64)]:
            with self.subTest(field=field,value=value):
                plan=valid();plan[field]=value
                with self.assertRaises(ValueError):cap(plan)
    def test_case_count_order_missing_and_boolean_refused(self):
        variants=[[],list(reversed(valid()['fixed_cases'])),[dict(c)for c in valid()['fixed_cases']]]
        variants[-1][0]['count']=True
        for cases in variants:
            plan=valid();plan['fixed_cases']=cases
            with self.assertRaises(ValueError):cap(plan)
        plan=valid();plan['fixed_cases'][3]['count']=602
        with self.assertRaises(ValueError):cap(plan)
    def test_row_case_and_total_caps_cannot_expand_or_disappear(self):
        for key in ['row_bytes','case_bytes','total_bytes']:
            for bad in [True,0,-1,2**65,valid()['research_journal_caps'][key]+1]:
                plan=valid();plan['research_journal_caps'][key]=bad
                with self.assertRaises(ValueError):cap(plan)
        plan=valid();del plan['research_journal_caps']
        with self.assertRaises(ValueError):cap(plan)
        self.assertLessEqual(905*ROW,TOTAL);self.assertLessEqual(601*ROW,CASE)
    def test_research_wrapper_reverses_exactly_and_original_source_is_unchanged(self):
        proof=json.loads((H/'research-owner-derivation.json').read_text())
        text=(H/'research-owner.py').read_text()
        self.assertEqual(sha(text.encode()),proof['derived_sha256'])
        for edit in reversed(proof['edits']):
            self.assertEqual(text.count(edit['after']),edit['count'])
            text=text.replace(edit['after'],edit['before'])
        self.assertEqual(text.encode(),(H/'owner.py').read_bytes())
        self.assertEqual(sha(text.encode()),proof['source_sha256'])
        self.assertIn('0<value<=16*1024**2',PRIMARY.read_text())

if __name__=='__main__':
    unittest.main(verbosity=2)
