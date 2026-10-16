"""Authored serialization/coverage probes; no public or private sensor rows."""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from admission import TimeBinActivityAdmission
from public_replay import compact, paired_window_identity, paired_summary, score
from test_admission import event, stream


def measured_row(frame='authored-device'):
    detector=TimeBinActivityAdmission(20)
    for value in stream(20,4):
        value['frame_id']=frame
        value['source_domain_available_ns']=value['timestamp_ns']
        detector.accept(value)
    return compact(detector.estimate(),{'ns':4_000_000_000,'index':80,'source_segment':0})


def evaluated(rows, slots):
    with tempfile.TemporaryDirectory()as name:
        root=Path(name);output=root/'outputs.jsonl';schedule=root/'evaluation.jsonl'
        output.write_text(''.join(json.dumps(r)+'\n'for r in rows))
        schedule.write_text(''.join(json.dumps(r)+'\n'for r in slots))
        segments=[{'first':0,'last':200,'start':0,'end':10_000_000_000,'label':1,'seg':0}]
        return score(output,segments,schedule)


class ReplayContractControls(unittest.TestCase):
    def test_compact_keeps_exact_window_query_and_used_source_lineage(self):
        row=measured_row()
        self.assertEqual((row['w0'],row['w1'],row['t']),('0','4000000000','4000000000'))
        self.assertEqual((row['fi'],row['ft'],row['u'],row['ut']),(0,'0',79,'3950000000'))
        self.assertIsInstance(row['cs'],int)
        self.assertEqual(row['qs'][1],'authored-device')
        self.assertEqual(row['us'],0)
        self.assertIsNotNone(paired_window_identity(row))

    def test_matching_available_actual_cue_is_not_replaced_with_unknown(self):
        row=measured_row();slot={'t':row['t'],'i':80,'seg':0,'qs':row['qs'],'a':'4000000000'}
        result,_=evaluated([row],[slot])
        self.assertEqual(result['grouped']['positive']['stationary_candidate'],1)
        self.assertEqual(result['evaluation_unknown_or_available_reasons']['actual_candidate_available'],1)

    def test_same_target_different_raw_scope_is_not_a_window_pair(self):
        left,right=measured_row('frame-a'),measured_row('frame-b')
        result=paired_summary({paired_window_identity(left):left['s']},
                              {paired_window_identity(right):right['s']})
        self.assertEqual(result['matched_queries'],0)
        self.assertEqual(result['same_query_different_window_or_scope'],1)
        self.assertEqual((result['fifty_only'],result['twenty_only']),(1,1))

    def test_invalid_window_length_and_cross_epoch_used_sample_are_rejected(self):
        row=measured_row();bad=copy.deepcopy(row);bad['w0']='100000000'
        with self.assertRaises(ValueError):paired_window_identity(bad)
        bad=copy.deepcopy(row);bad['us']=[*row['qs']];bad['us'][2]='other-raw-epoch'
        with self.assertRaises(ValueError):paired_window_identity(bad)
        bad=copy.deepcopy(row);bad['ut']=bad['w1']
        with self.assertRaises(ValueError):paired_window_identity(bad)

    def test_missing_or_capacity_sealed_cue_remains_unknown_in_positive_denominator(self):
        row=measured_row();slot={'t':row['t'],'i':80,'seg':0,'qs':row['qs'],'a':'4000000000'}
        value,targets=evaluated([{'k':'reset','t':None,'s':'unknown','r':'context_capacity_requires_fresh_candidate'}],[slot])
        self.assertEqual(value['scheduled_queries'],1)
        self.assertEqual(value['grouped']['positive']['support'],1)
        self.assertEqual(value['grouped']['positive']['unknown'],1)
        self.assertEqual(targets,{})
        self.assertEqual(value['evaluation_unknown_or_available_reasons']['no_candidate_at_observed_source_slot'],1)

    def test_late_window_cannot_backfill_a_historical_unknown_query(self):
        row=measured_row();slot={'t':row['t'],'i':80,'seg':0,'qs':row['qs'],'a':'4000000000'}
        prefix,_=evaluated([],[slot])
        late=copy.deepcopy(row);late.update(qt='4010000000',a='4020000000',i=81)
        full,_=evaluated([late],[slot])
        self.assertEqual(prefix['grouped'],full['grouped'])
        self.assertEqual(full['grouped']['positive']['unknown'],1)
        self.assertEqual(full['evaluation_unknown_or_available_reasons']['candidate_not_available_at_evaluation_slot'],1)
        self.assertEqual(full['actual_cues_not_used_at_evaluation_slot'],1)

    def test_adapter_epoch_window_resets_share_strict_raw_watermark_without_eviction(self):
        detector=TimeBinActivityAdmission(20)
        for index in range(20):
            result=detector.accept(event(index,index*50_000_000,adapter_epoch='derived-'+str(index)))
            self.assertEqual(result['state'],'unknown')
        self.assertEqual(len(detector.watermarks),1)
        self.assertFalse(detector.sealed)
        result=detector.accept(event(1,50_000_000,adapter_epoch='new-label-cannot-rewind'))
        self.assertEqual(result['reason'],'nonincreasing_source_time_or_index')


if __name__=='__main__':unittest.main()
