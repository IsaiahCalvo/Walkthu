"""MIT. Authored ownership graph controls; no compiler or estimator."""
import unittest
from ownership import OwnershipLedger,parse_stat

def row(pid,ppid,pgid=None,start=None,state='S'):
    return {'pid':pid,'ppid':ppid,'pgid':pid if pgid is None else pgid,
            'start_ticks':pid*10 if start is None else start,'state':state}

class OwnershipControls(unittest.TestCase):
    def setUp(self):self.owner=OwnershipLedger(10,100);self.root=row(10,1)
    def observe(self,*rows):return self.owner.update({v['pid']:v for v in [self.root,*rows]})
    def test_compiler_descendant_in_separate_group_is_owned(self):
        result=self.observe(row(20,10,20),row(30,20,30),row(40,30,40))
        self.assertEqual([v['pid']for v in result],[20,30,40])
    def test_unordered_proc_snapshot_still_finds_full_chain(self):
        self.assertEqual([v['pid']for v in self.observe(row(40,30),row(30,20),row(20,10))],[20,30,40])
    def test_foreign_process_not_owned_by_matching_group(self):
        self.assertEqual([v['pid']for v in self.observe(row(20,10),row(99,1,20))],[20])
    def test_adopted_subreaper_child_is_owned(self):
        self.assertEqual([v['pid']for v in self.observe(row(40,10,40))],[40])
    def test_live_remembered_identity_survives_parent_change(self):
        self.observe(row(20,10),row(30,20));result=self.observe(row(30,1))
        self.assertEqual([v['pid']for v in result],[30])
    def test_PID_reuse_does_not_retain_old_ownership(self):
        self.observe(row(20,10));self.assertEqual(self.observe(row(20,1,start=999)),[])
    def test_reused_PID_actual_new_child_is_new_owned_identity(self):
        self.observe(row(20,10));self.observe(row(20,10,start=999))
        self.assertEqual(self.owner.observed,{(20,200),(20,999)})
    def test_zombie_is_retained_for_cleanup(self):
        self.assertEqual(self.observe(row(20,10,state='Z'))[0]['state'],'Z')
    def test_no_process_after_owned_exit_means_empty_current_not_history(self):
        self.observe(row(20,10));self.assertEqual(self.observe(),[])
        self.assertEqual(self.owner.observed,{(20,200)})
    def test_grandchild_after_parent_group_change_is_owned(self):
        self.observe(row(20,10));self.assertEqual([v['pid']for v in self.observe(row(20,10,999),row(30,20,300))],[20,30])
    def test_root_identity_mismatch_fails_sticky(self):
        with self.assertRaisesRegex(RuntimeError,'root-identity'):self.owner.update({10:row(10,1,start=999)})
        with self.assertRaisesRegex(RuntimeError,'already-failed'):self.observe()
    def test_root_missing_fails(self):
        with self.assertRaisesRegex(RuntimeError,'root-identity'):self.owner.update({})
    def test_capacity_fault_is_sticky_not_silent_history_drop(self):
        self.owner=OwnershipLedger(10,100,1);self.observe(row(20,10))
        with self.assertRaisesRegex(RuntimeError,'capacity'):self.observe(row(30,10))
        with self.assertRaisesRegex(RuntimeError,'already-failed'):self.observe()
    def test_stat_parser_uses_final_comm_separator(self):
        fields=['S','10','40']+['0']*16+['12345']
        parsed=parse_stat(40,'40 (odd ) process name) '+' '.join(fields))
        self.assertEqual(parsed,row(40,10,40,12345))

if __name__=='__main__':unittest.main()
