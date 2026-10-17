"""MIT. Authored parser/byte guards; no guest/native/model/trace qualification."""
import unittest
from service_parser import parse
from journal_audit import obj,ns


class ParserControls(unittest.TestCase):
    def fixture(self):
        b={k:'a'*64 for k in ('artifact_sha256','case_sha256','level1_proof_sha256')}
        r=dict(b,walkthu_v2_service_status='passed-public8-android-production-v2-service-only',calls='18',emissions='8',witnesses='8',
            private_service_pid='123',private_service_start_ticks='456',max_call_ms='5',private_journal_sha256='b'*64,
            native_closed='true',binder_death_observed='true',old_process_absent='true',RN_module_exercised='false',
            native_qualified='false',hardware_qualified='false')
        return b,r
    def text(self,r):return '\n'.join('INSTRUMENTATION_RESULT: '+k+'='+v for k,v in r.items())+'\nINSTRUMENTATION_CODE: -1\n'
    def test_exact_marker_parser_not_a_runtime_proof(self):
        b,r=self.fixture();self.assertEqual(parse(self.text(r),b)['status'],'passed')
    def test_changed_count_or_scope_refused(self):
        for k,v in [('calls','17'),('witnesses','7'),('native_closed','false'),('RN_module_exercised','true')]:
            b,r=self.fixture();r[k]=v
            with self.subTest(k=k),self.assertRaises(ValueError):parse(self.text(r),b)
    def test_foreign_Level1_digest_refused(self):
        b,r=self.fixture();r['level1_proof_sha256']='c'*64
        with self.assertRaises(ValueError):parse(self.text(r),b)
    def test_duplicate_terminal_or_field_refused(self):
        b,r=self.fixture()
        for suffix in ('INSTRUMENTATION_CODE: -1\n','INSTRUMENTATION_RESULT: calls=18\n'):
            with self.assertRaises(ValueError):parse(self.text(r)+suffix,b)
    def test_duplicate_and_nonfinite_private_JSON_refused(self):
        for raw in (b'{"value":1,"value":2}',b'{"value":NaN}'):
            with self.assertRaises(ValueError):obj(raw)
    def test_source_clock_remains_canonical_int64(self):
        self.assertEqual(ns('123'),123)
        for value in (123,True,'01','-1',str(2**63)):
            with self.assertRaises(ValueError):ns(value)


if __name__=='__main__':unittest.main()
