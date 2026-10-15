from dataclasses import dataclass
import math
import unittest

from start_at_fix import first_fix_time, run_native


@dataclass(frozen=True)
class Event:
    t: float
    kind: str
    values: dict
    event_id: str
    native_time: float | None = None


SHAPE = (40,43,47,46,42,38,35,36,39,43,48,45,41,37,34,39)


def episode(start, offset=0):
    return [Event(start+i*.5,'magnetic',{'x':v+offset,'y':0,'z':0},f'm{start+i*.5}',
                  1000+start+i*.5) for i,v in enumerate(SHAPE)]


class StartAtFixTests(unittest.TestCase):
    def test_prefix_magnetic_history_cannot_create_a_return_after_cutoff(self):
        events = episode(0)+episode(50)
        self.assertEqual(len(run_native(events,'device').pairs),1)
        cutoff = run_native(events,'device',50)
        self.assertEqual(cutoff.pairs,())
        self.assertEqual(cutoff.diagnostics['retained_informative_windows'],1)

    def test_prefix_changes_never_change_filtered_decisions(self):
        suffix = episode(50)+episode(100)
        a = run_native(episode(0)+suffix,'device',50)
        b = run_native(episode(0,offset=100)+suffix,'device',50)
        self.assertEqual(a.decisions,b.decisions)
        self.assertEqual(a.pairs,b.pairs)
        self.assertEqual(a.diagnostics,b.diagnostics)

    def test_pre_fix_radio_cannot_be_inherited(self):
        prefix = [Event(49,'wifi',{'id':'pre-fix-only','rssi_dbm':-40},'wifi')]
        cutoff = run_native(prefix+episode(50),'device',50)
        self.assertEqual(cutoff.decisions[0][2],frozenset())
        self.assertEqual(cutoff.timing['discarded_before_fix_by_kind'],{'wifi':1})

    def test_post_fix_radio_is_used_only_after_receipt(self):
        rows = [Event(50,'wifi',{'id':'available','rssi_dbm':-40},'wifi')]+episode(50)
        rows.insert(len(rows)-1,Event(57.5,'wifi',{'id':'fresh','rssi_dbm':-40},'new'))
        cutoff = run_native(rows,'device',50)
        self.assertEqual(cutoff.decisions[0][2],frozenset({'fresh'}))

    def test_only_first_reference_timestamp_is_accessed(self):
        class Initial:
            t = 50
            def __getattr__(self,name):
                raise AssertionError('Coordinates/floor must never be read')
        class Later:
            def __getattribute__(self,name):
                raise AssertionError('Future reference must never be read')
        self.assertEqual(first_fix_time([Initial(),Later()]),50)

    def test_missing_or_invalid_initial_fix_fails_without_guessing(self):
        for refs in ([],[type('Ref',(),{'t':None})()],[type('Ref',(),{'t':math.nan})()]):
            with self.assertRaises(ValueError):
                first_fix_time(refs)

    def test_first_window_waits_for_16_new_samples(self):
        prefix = episode(0)
        run = run_native(prefix+episode(50)[:15],'device',50)
        self.assertEqual(run.decisions,())
        self.assertIsNone(run.timing['first_emitted_window_delay_from_start_s'])
        ready = run_native(prefix+episode(50),'device',50)
        self.assertEqual(ready.timing['first_emitted_window_delay_from_start_s'],7.5)

    def test_no_inherited_state_across_repeated_calls(self):
        self.assertEqual(run_native(episode(50),'device',50),run_native(episode(50),'device',50))

    def test_exact_fix_boundary_is_included_with_epochs_unchanged(self):
        run = run_native(episode(50),'device',50)
        self.assertEqual(run.decisions[0][0].start_s,1050)
        self.assertEqual(run.decisions[0][1],57.5)
        self.assertEqual(run.timing['first_observation_delay_from_start_s'],0)

    def test_empty_or_after_end_start_fails(self):
        for events,start in (([],0),(episode(0),100),(episode(0),math.inf)):
            with self.assertRaises(ValueError):
                run_native(events,'device',start)


if __name__ == '__main__':
    unittest.main()
