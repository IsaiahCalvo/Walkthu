"""Authored source-only repair controls, UNRUN; no candidate/SDK/AVD/process scans."""
import ast,copy,difflib,hashlib,json,types,unittest
from pathlib import Path
from policy import GuardSchedule,metadata_stamp,body_facts,require_same_body_and_metadata,command_observation,fresh_admission
HERE=Path(__file__).resolve().parent
class Clock:
    value=0.
    def __call__(self):return self.value
class Controls(unittest.TestCase):
    def test_unconditional_clock_survives_skipped_deep_checks(self):
        now=Clock();schedule=GuardSchedule(0,now);self.assertTrue(schedule.due());schedule.complete()
        now.value=.1;self.assertFalse(schedule.due());self.assertTrue(schedule.due(force=True))
        now.value=240
        with self.assertRaises(TimeoutError):schedule.due()
    def test_observed_sampling_gap_is_not_fabricated_point_five(self):
        now=Clock();schedule=GuardSchedule(0,now);schedule.complete();now.value=7;schedule.complete()
        self.assertEqual(schedule.facts()['largest_observed_completion_gap_s'],7)
        self.assertFalse(schedule.facts()['continuous_or_hard_resource_enforcement'])
    def test_same_body_changed_inode_ctime_or_ownership_is_held(self):
        original=types.SimpleNamespace(st_dev=1,st_ino=2,st_mode=0o100644,st_nlink=1,st_uid=1000,st_size=5,st_mtime_ns=7,st_ctime_ns=8)
        first=body_facts(original,'a'*64);require_same_body_and_metadata(first,body_facts(original,'a'*64))
        for key in ('st_dev','st_ino','st_mode','st_nlink','st_uid','st_size','st_mtime_ns','st_ctime_ns'):
            changed=copy.copy(original);setattr(changed,key,getattr(changed,key)+1)
            self.assertNotEqual(metadata_stamp(original),metadata_stamp(changed))
            with self.assertRaises(ValueError):require_same_body_and_metadata(first,body_facts(changed,'a'*64))
    def test_git_refusal_and_late_zero_are_distinct_retained_facts(self):
        for code,wall,expected in ((0,14.99,'observed-zero-within-cap'),(0,15,'late'),(128,.2,'nonzero'),(None,1,'unknown-or-interrupted')):
            row=command_observation('status',['git','status'],code,wall,b'authored refusal')
            self.assertEqual(row['status'],expected);self.assertEqual(row['exit_code'],code)
            self.assertEqual(row['stderr_sha256'],hashlib.sha256(b'authored refusal').hexdigest())
        self.assertTrue(command_observation('status',['git'],1,1,b'x'*8193)['stderr_truncated'])
    def valid_capture(self):
        proposal=[{'path':'/workspace/scratch/dormant','head':'a'*40,'branch':'refs/heads/retained'}]
        roots=['/workspace/scratch/indoor-runtime','/workspace/scratch/native-basalt-model-directory']
        capture={'schema':'walkthu-v20-fresh-readonly-capture/v1','retirement_authorized':False,'captured_epoch_s':1000,'candidate_paths':[proposal[0]['path']],'candidate_refs':proposal,'required_owner_ids':['root','native'],'owner_clearances':[{'owner':owner,'current_and_prospective':'CLEAR','candidate_paths':[proposal[0]['path']]}for owner in ('root','native')],'active_source_roots':roots,'active_worktrees_excluded':roots,'root_HEAD':'b'*40,'owned_forecast_bytes':128*1024**2,'other_reserved_bytes':256*1024**2,'joint_forecast_bytes':384*1024**2,'external_alias_scopes':[{'path':'/workspace/scratch/source-alias-hold','max_depth':2}]}
        return proposal,capture
    def test_stale_or_missing_owner_and_active_candidate_refuse(self):
        proposal,original=self.valid_capture();fresh_admission(original,proposal,1000)
        for change in ('stale','missing-owner','active-candidate','missing-new-checkout','changed-ref','retirement','stale-resource-forecast','missing-alias-scope'):
            c=copy.deepcopy(original)
            if change=='stale':c['captured_epoch_s']=699
            elif change=='missing-owner':c['owner_clearances'].pop()
            elif change=='active-candidate':c['active_source_roots'].append(proposal[0]['path'])
            elif change=='missing-new-checkout':c['active_source_roots'].remove('/workspace/scratch/native-basalt-model-directory')
            elif change=='changed-ref':c['candidate_refs'][0]['head']='c'*40
            elif change=='stale-resource-forecast':c['joint_forecast_bytes']=0
            elif change=='missing-alias-scope':c.pop('external_alias_scopes')
            else:c['retirement_authorized']=True
            with self.assertRaises(ValueError):fresh_admission(c,proposal,1000)
    def test_source_derivation_reversible_and_postfacts_actually_compared(self):
        meta=json.loads((HERE/'source-derivation.json').read_bytes());old=''.join(difflib.restore(meta['reversible_ndiff'],1));new=''.join(difflib.restore(meta['reversible_ndiff'],2))
        self.assertEqual(hashlib.sha256(old.encode()).hexdigest(),meta['original_source_sha256'])
        self.assertEqual(new,(HERE/'audit.py').read_text());ast.parse(new)
        self.assertIn('require_same_body_and_metadata(first_facts,blob(f,oid))',new)
        self.assertIn('ACTIVE[:]=fresh_admission',new)
if __name__=='__main__':unittest.main()
