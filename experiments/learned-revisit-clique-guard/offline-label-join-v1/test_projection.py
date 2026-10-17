"""Authored DTO/trajectory fixtures only; never opens cached source bodies."""
from dataclasses import asdict
import hashlib
import json
from pathlib import Path
import unittest
from projection import load_labels, sealed_inputs, summarize_join

ROOT = Path(__file__).resolve().parents[3]
BODY = (ROOT/'experiments/learned-revisit-reference-labels/reference_labels.py').read_bytes()


def blob(value): return json.dumps(value,sort_keys=True).encode()
def digest(value): return hashlib.sha256(value).hexdigest()


class OfflineJoinControls(unittest.TestCase):
    def fixture(self,distance=8,missing=False,confidence='withdrawn'):
        labels,_ = load_labels(BODY)
        old = labels.Window('old',0,200_000)
        queries = [labels.Prediction(labels.Window('q'+str(i),40_000_000+i*400_000,40_200_000+i*400_000),
            status,'old' if status=='candidate' else None,'forward' if status=='candidate' else None,
            200_000 if status=='candidate' else None) for i,status in enumerate(('candidate','low_information','ambiguous'))]
        batch=labels.seal_predictions([old],queries,1_000_000)
        raw={'training':[asdict(old)],'queries':[asdict(p) for p in queries],'cutoff_us':1_000_000,'excluded_split_boundary_windows':0}
        decisions=[]
        for p in raw['queries']:
            decisions.append({'query_id':p['window']['id'],'original_prediction':p,'guard':{
                'contract':'walkthu-original-temporal-overlap-clique-v1','original_status':p['status'],
                'confidence':confidence if p['status']=='candidate' else 'original-abstention',
                'original_classifier_rewritten':False,'reference_labels_used':False,
                'physical_revisit_qualified':False,'automatic_fix_authorized':False}})
        poses=[labels.Pose(str(i),t,None if missing and t==40_000_000 else
            (0.0 if t<20_000_000 else distance,0.0,0.0)) for i,t in enumerate(range(0,41_200_001,100_000))]
        return labels,batch,raw,decisions,labels.Trajectory(batch,poses)

    def decode(self,labels,raw,decisions,pin=None,dpin=None):
        p=blob(raw);d=b''.join(blob(row)+b'\n' for row in decisions)
        return sealed_inputs(labels,p,d,pin or digest(p),dpin or digest(d),3,1)

    def join(self,distance=8,missing=False,confidence='withdrawn'):
        labels,batch,raw,decisions,trajectory=self.fixture(distance,missing,confidence)
        batch2,copy=self.decode(labels,raw,decisions)
        self.assertEqual(batch,batch2)
        original=labels.label_all_queries(batch,trajectory)
        projected,summary=labels.projected_labels(batch,trajectory)
        joined,rows=summarize_join(batch,copy,projected,original,summary)
        return joined,rows

    def test_exact_existing_eight_metre_boundary_and_old_counts(self):
        joined,rows=self.join();self.assertEqual(joined['original_false_candidates'],1)
        self.assertEqual(joined['false_candidates_by_guard'],{'retained':0,'withdrawn':1,'unknown':0})
        self.assertEqual(len(rows),3)

    def test_below_old_boundary_is_not_positive_or_negative_truth(self):
        joined,_=self.join(7.999);self.assertEqual(joined['reference_category_counts'],{'not-established-as-negative':3})
        self.assertEqual(joined['original_false_candidates'],0)

    def test_missing_full_window_reference_stays_unknown(self):
        joined,_=self.join(missing=True);self.assertEqual(joined['reference_category_counts']['unknown-reference-coverage'],1)
        self.assertEqual(joined['original_false_candidates'],0)

    def test_retained_false_candidate_is_not_hidden(self):
        joined,_=self.join(confidence='retained');self.assertEqual(joined['false_candidates_by_guard']['retained'],1)

    def test_unknown_guard_false_candidate_is_explicit(self):
        joined,_=self.join(confidence='unknown');self.assertEqual(joined['false_candidates_by_guard']['unknown'],1)

    def test_no_training_opportunity_not_removed(self):
        labels,_=load_labels(BODY);q=labels.Prediction(labels.Window('alone',40_000_000,40_200_000),'low_information')
        batch=labels.seal_predictions([], [q],1_000_000)
        trajectory=labels.Trajectory(batch,[labels.Pose('a',0,(0.,0.,0.))])
        projected,summary=labels.projected_labels(batch,trajectory)
        self.assertEqual(projected,[('alone','no-eligible-training')])
        self.assertEqual(summary,labels.label_all_queries(batch,trajectory))

    def test_changed_reference_definition_rejected_before_exec(self):
        with self.assertRaises(ValueError):load_labels(BODY+b'\n')

    def test_prediction_seal_drift_rejected(self):
        labels,_,raw,d,_=self.fixture()
        with self.assertRaises(ValueError):self.decode(labels,raw,d,pin='0'*64)

    def test_guard_decision_seal_drift_rejected(self):
        labels,_,raw,d,_=self.fixture()
        with self.assertRaises(ValueError):self.decode(labels,raw,d,dpin='0'*64)

    def test_missing_query_cannot_shrink_denominator(self):
        labels,_,raw,d,_=self.fixture()
        with self.assertRaises(ValueError):self.decode(labels,raw,d[:-1])

    def test_reordered_guard_queries_rejected(self):
        labels,_,raw,d,_=self.fixture()
        with self.assertRaises(ValueError):self.decode(labels,raw,list(reversed(d)))

    def test_changed_original_prediction_rejected(self):
        labels,_,raw,d,_=self.fixture();d[0]['original_prediction']=dict(d[0]['original_prediction'],prior_anchor_us=0)
        with self.assertRaises(ValueError):self.decode(labels,raw,d)

    def test_original_abstention_cannot_be_revived(self):
        labels,_,raw,d,_=self.fixture();d[1]['guard']['confidence']='retained'
        with self.assertRaises(ValueError):self.decode(labels,raw,d)

    def test_projection_aggregate_drift_rejected(self):
        labels,batch,_,d,trajectory=self.fixture();old=labels.label_all_queries(batch,trajectory)
        projected,summary=labels.projected_labels(batch,trajectory);summary['counts']['all_queries']=2
        with self.assertRaises(ValueError):summarize_join(batch,d,projected,old,summary)

    def test_foreign_projected_identity_rejected(self):
        labels,batch,_,d,trajectory=self.fixture();old=labels.label_all_queries(batch,trajectory)
        projected,summary=labels.projected_labels(batch,trajectory);projected[0]=('foreign',projected[0][1])
        with self.assertRaises(ValueError):summarize_join(batch,d,projected,old,summary)


if __name__=='__main__':unittest.main()
