import json
import math
from pathlib import Path
import tempfile
import zipfile
import unittest
from dataclasses import replace

from baseline import Baseline, evaluate
from loaders import load_ipin, load_iphone
from model import Event, Recording, Reference
from scenarios import perturb, synthetic


class CausalReplayTests(unittest.TestCase):
    def test_future_observations_and_labels_cannot_change_earlier_scores(self):
        original=synthetic()
        changed=Recording([replace(e,values={**e.values,'hpa':900})
                           if e.kind=='pressure' and e.t>30 else e for e in original.events],
                          [replace(r,floor=99,x=999) if r.t>30 else r for r in original.references],
                          original.metadata)
        a=evaluate(original)['evaluations'][:3]
        b=evaluate(changed)['evaluations'][:3]
        self.assertEqual(a,b)

    def test_correction_is_scored_before_it_is_applied(self):
        r=synthetic()
        r.references=[replace(x,floor=99) if x.t==20 else x for x in r.references]
        output=evaluate(r,later_fix_indices=[2])
        at20=next(s for s in output['evaluations'] if s['t']==20)
        self.assertFalse(at20['floor_correct'])
        self.assertEqual(at20['confirmed_fixes'],1)
        self.assertEqual(output['final']['confirmed_fixes'],2)

    def test_orientation_page_edits_and_nodes_do_not_supply_physical_fixes(self):
        engine=Baseline()
        for kind,values in [('orientation',{'device_yaw_rad':0}),
                            ('document-edit',{'floor':99,'x':999,'y':999}),
                            ('node',{'floor':99,'x':999,'y':999})]:
            engine.accept(Event(0,kind,values,'test'))
        self.assertEqual(engine.confirmed_fixes,0)
        self.assertIsNone(engine.heading)
        self.assertIsNone(engine.estimate(0)['floor'])

    def test_missing_walk_heading_makes_trajectory_unknown(self):
        r=perturb(synthetic(),'no_heading')
        out=evaluate(r)
        self.assertEqual(out['summary']['position_unknown'],8)
        self.assertEqual(out['summary']['position_scored'],0)
        self.assertGreater(out['final']['distance_m'],0)

    def test_stale_pressure_never_freezes_as_confident_floor(self):
        engine=Baseline()
        engine.accept(Event(0,'pressure',{'hpa':1000},'test'))
        engine.accept(Event(0,'fix',{'floor':2,'x':0,'y':0},'test'))
        self.assertEqual(engine.estimate(1)['floor'],2)
        self.assertIsNone(engine.estimate(4)['floor'])

    def test_absent_motion_does_not_prove_stationarity_after_a_fix(self):
        engine=Baseline()
        engine.accept(Event(0,'fix',{'floor':2,'x':0,'y':0},'test'))
        self.assertEqual(engine.estimate(0)['x'],0)
        self.assertIsNone(engine.estimate(1)['x'])

    def test_outage_does_not_integrate_missing_direction_history(self):
        out=evaluate(perturb(synthetic(),'dropout'))
        self.assertGreater(out['summary']['position_unknown'],0)

    def test_no_pressure_ablation_reports_unknown(self):
        out=evaluate(perturb(synthetic(),'no_pressure'))
        self.assertEqual(out['summary']['floor_unknown'],8)
        self.assertEqual(out['summary']['floor_correct'],0)

    def test_replay_scenarios_are_seeded_and_deterministic(self):
        r=synthetic()
        self.assertEqual(perturb(r,'random_loss',7).events,perturb(r,'random_loss',7).events)
        self.assertNotEqual(perturb(r,'random_loss',7).events,perturb(r,'random_loss',8).events)

    def test_baseline_rejects_time_travel(self):
        engine=Baseline()
        engine.accept(Event(3,'noop',{},'test'))
        with self.assertRaises(ValueError):
            engine.accept(Event(2,'noop',{},'test'))

    def test_known_synthetic_heading_can_move_without_reference_leak(self):
        out=evaluate(synthetic())
        self.assertEqual(out['summary']['position_scored'],8)
        self.assertLess(out['summary']['position_mean_error_m'],1e-10)
        # This only validates generated heading/step bookkeeping.
        self.assertEqual(out['summary']['simulated_later_confirmations'],0)


class LoaderTests(unittest.TestCase):
    def test_ipin_counter_field_and_two_clocks_and_hidden_labels(self):
        data=('PRES;1;10001;1000;3\n'
              'POSI;2;1;60;20;2;70\n'
              'ACCE;3;10003;1;2;9.8;3\n'
              'POSI;4;2;60.00001;20;3;70\n')
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'route.txt';p.write_text(data)
            r=load_ipin(p)
        self.assertEqual(len(r.events),2)
        self.assertEqual([x.floor for x in r.references],[2,3])
        self.assertEqual(r.events[0].native_time,10001)
        self.assertEqual(r.events[0].received_time,1)
        self.assertEqual(r.events[1].values['z'],9.8)
        self.assertNotIn('POSI',[x.kind for x in r.events])

    def test_separate_scoring_labels_do_not_enter_observation_stream(self):
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'public.zip'
            with zipfile.ZipFile(p,'w') as z:
                z.writestr('package/score.txt','PRES;1;10001;1000;3\nPRES;3;10003;999;3\n')
                z.writestr('package/truth.csv','1,20,60,2,70\n3,20,60.00001,3,70\n')
            r=load_ipin(p,'score.txt','truth.csv')
        self.assertEqual(len(r.references),2)
        self.assertEqual([e.kind for e in r.events],['pressure','pressure'])
        self.assertNotIn('floor',r.events[0].values)

    def test_iphone_units_raw_timestamp_and_checkpoints_are_not_truth(self):
        obj={'format':'walkthu-motion-check/v1',
             'device':{'units':{'acceleration':'g'}},'initialClock':{},
             'events':[{'elapsedMs':2000,'type':'acceleration',
                        'data':{'timestamp':1234,'x':1,'y':0,'z':0}},
                       {'elapsedMs':2100,'type':'checkpoint',
                        'data':{'label':'PRIVATE Room 204'}}]}
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'phone.json';p.write_text(json.dumps(obj));r=load_iphone(p)
        self.assertAlmostEqual(r.events[0].values['x'],9.80665)
        self.assertEqual(r.events[0].native_time,1234)
        self.assertEqual(r.events[0].received_time,2)
        self.assertEqual(r.events[0].raw,obj['events'][0])
        self.assertEqual(r.references,[])
        self.assertNotIn('PRIVATE',str(r.events[1].values))

    def test_unknown_owner_acceleration_units_fail_closed(self):
        obj={'format':'walkthu-motion-check/v1','device':{'units':{}},
             'events':[{'elapsedMs':0,'type':'acceleration','data':{'x':1,'y':0,'z':0}}]}
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'phone.json';p.write_text(json.dumps(obj))
            with self.assertRaises(ValueError):
                load_iphone(p)


if __name__=='__main__':
    unittest.main()
