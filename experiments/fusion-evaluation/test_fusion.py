import math
import unittest
from fusion import Event, Fusion, replay


def event(t, kind, **values):
    return Event(t, kind, values, 'synthetic_fixture')


def start(**overrides):
    return event(0, 'fix', **dict(x=0., y=0., sigma=.2, floor=0, heading=0., id='entry', **overrides))


def pressure(t, height, **extras):
    return event(t, 'pressure', hpa=1013.25*math.exp(-height/8434.5), **({'age_s':0}|extras))


class FusionRequirements(unittest.TestCase):
    def test_known_heading_straight_hallway(self):
        states = replay([start()] + [event(t, 'step', distance=1) for t in range(1, 11)])
        self.assertAlmostEqual(states[-1].x, 10)
        self.assertAlmostEqual(states[-1].y, 0)

    def test_start_pin_does_not_supply_map_heading(self):
        states = replay([event(0, 'fix', x=2., y=3., sigma=.2), event(1, 'step', distance=1)])
        self.assertEqual((states[-1].x, states[-1].y), (2., 3.))
        self.assertEqual(states[-1].unprojected_distance, 1)
        self.assertIsNone(states[-1].heading)

    def test_uninitialized_motion_does_not_invent_position(self):
        s = replay([event(0, 'step', distance=1)])[-1]
        self.assertIsNone(s.x)

    def test_initial_fix_not_made_exact(self):
        s = replay([start()])[-1]
        self.assertGreater(s.position_variance, 0)

    def test_gyro_turn_changes_known_heading(self):
        s = replay([start(), event(1, 'gyro', yaw_rate=math.pi/2, dt=1), event(1, 'step', distance=2)])[-1]
        self.assertAlmostEqual(s.x, 0)
        self.assertAlmostEqual(s.y, 2)

    def test_position_fix_does_not_magically_fix_heading(self):
        states = replay([start(), event(1, 'gyro', yaw_rate=.1, dt=1), event(2, 'fix', x=0., y=0., sigma=.2)])
        self.assertAlmostEqual(states[-1].heading, .1)

    def test_page_edit_has_no_position_or_floor_effect(self):
        a, b = replay([start(), event(1, 'page_edit', page='basement-old-note')])
        self.assertEqual((a.x,a.y,a.confirmed_floor,a.estimated_floor,a.heading,a.position_variance),
                         (b.x,b.y,b.confirmed_floor,b.estimated_floor,b.heading,b.position_variance))
        self.assertEqual(b.page, 'basement-old-note')

    def test_asset_pin_is_not_current_location(self):
        a,b = replay([start(), event(1, 'node', x=800, y=900, floor=6)])
        self.assertEqual((a.x,a.y,a.confirmed_floor,a.estimated_floor,a.position_variance),
                         (b.x,b.y,b.confirmed_floor,b.estimated_floor,b.position_variance))

    def test_page_link_does_not_calibrate_metric_position(self):
        a,b = replay([start(), event(1, 'page_link', **{'from':'west','to':'east','side':'right'})])
        self.assertEqual((a.x,a.y,a.heading,a.position_variance), (b.x,b.y,b.heading,b.position_variance))

    def test_pause_does_not_process_steps(self):
        s = replay([start(),event(1,'pause'),event(2,'step',distance=100)])[-1]
        self.assertEqual(s.x, 0)

    def test_resume_explicitly_grows_uncertainty(self):
        a,b,c = replay([start(),event(1,'pause'),event(2,'resume')])
        self.assertGreater(c.position_variance, a.position_variance)
        self.assertIn('resume_needs_location_confirmation',c.diagnostics)

    def test_future_events_do_not_rewrite_past_outputs(self):
        prefix=[start(),event(1,'step',distance=1)]
        before=replay(prefix)
        after=replay(prefix+[event(2,'fix',x=100.,y=100.,sigma=.1)])
        self.assertEqual(before, after[:2])

    def test_stairs_estimate_relative_floor(self):
        es=[pressure(0,0),start()]+[pressure(t,min(t,3)) for t in range(1,7)]
        s=replay(es)[-1]
        self.assertEqual(s.estimated_floor,1)
        self.assertEqual(s.confirmed_floor,0)

    def test_elevator_does_not_need_steps(self):
        es=[pressure(0,0),start()]+[pressure(t,min(t,3)*3) for t in range(1,7)]
        s=replay(es)[-1]
        self.assertEqual(s.estimated_floor,3)
        self.assertEqual(s.confirmed_floor,0)

    def test_pressure_without_floor_anchor_has_no_ordinal_floor(self):
        s=replay([pressure(0,0),pressure(1,3),pressure(4,3)])[-1]
        self.assertIsNone(s.estimated_floor)
        self.assertAlmostEqual(s.relative_height,3)

    def test_short_pressure_spike_does_not_change_floor(self):
        s=replay([pressure(0,0),start(),pressure(1,3),pressure(2,0),pressure(5,0)])[-1]
        self.assertEqual(s.estimated_floor,0)

    def test_stale_pressure_is_not_fused(self):
        s=replay([pressure(0,0),start(),pressure(1,9,age_s=5),pressure(4,9,age_s=5)])[-1]
        self.assertEqual(s.estimated_floor,0)
        self.assertIn('stale_pressure',s.diagnostics)

    def test_capture_dropout_increases_uncertainty(self):
        a,b=replay([start(),event(20,'gap',duration=20)])
        self.assertGreater(b.position_variance,a.position_variance)
        self.assertGreater(b.heading_variance,a.heading_variance)

    def test_single_magnetic_match_cannot_teleport_user(self):
        es=[start(),event(1,'step',distance=5),event(2,'revisit',anchor_id='entry',magnetic_score=1)]
        s=replay(es)[-1]
        self.assertEqual(s.x,5)
        self.assertIn('uncorroborated_revisit',s.diagnostics)

    def test_wrong_floor_revisit_is_rejected(self):
        es=[pressure(0,0),start(),pressure(1,3),pressure(4,3),event(5,'revisit',anchor_id='entry',magnetic_score=1,radio_score=1)]
        s=replay(es)[-1]
        self.assertIn('revisit_floor_conflict',s.diagnostics)

    def test_spatially_impossible_match_is_rejected(self):
        es=[start(),event(1,'step',distance=100),event(2,'fix',x=100.,y=0.,sigma=.1),
            event(3,'revisit',anchor_id='entry',magnetic_score=1,radio_score=1)]
        s=replay(es)[-1]
        self.assertIn('revisit_spatial_conflict',s.diagnostics)
        self.assertGreater(s.x,99)

    def test_future_anchor_not_available_to_online_filter(self):
        s=replay([start(),event(1,'revisit',anchor_id='future',magnetic_score=1,radio_score=1)])[-1]
        self.assertIn('unknown_revisit_anchor',s.diagnostics)

    def test_duplicate_magnetic_only_revisits_never_reduce_uncertainty(self):
        es=[start(),event(1,'step',distance=2)]
        before=replay(es)[-1]
        after=replay(es+[event(t,'revisit',anchor_id='entry',magnetic_score=1) for t in range(2,10)])[-1]
        self.assertEqual(after.position_variance,before.position_variance)

    def test_known_limitation_correlated_wrong_matches_can_pass_gates(self):
        # A nearby false match with two wrong high scores passes these gates.
        # The expected outcome is a documented failure, not an accuracy success.
        states=replay([start(),event(1,'step',distance=2),event(2,'revisit',anchor_id='entry',magnetic_score=1,radio_score=1)])
        self.assertIn('candidate_revisit_fused',states[-1].diagnostics)
        self.assertLess(states[-1].x,2)

    def test_known_limitation_pressure_drift_is_ambiguous(self):
        # Pressure from actual ascent and environmental pressure change can be
        # identical. A pressure-only estimator cannot distinguish these cases.
        es=[pressure(0,0),start(),pressure(1,3),pressure(4,3)]
        s=replay(es)[-1]
        self.assertEqual(s.estimated_floor,1)
        self.assertEqual(s.confirmed_floor,0)

    def test_invalid_or_backwards_timestamps_are_rejected(self):
        f=Fusion();f.process(start())
        for bad in [float('nan'),-1]:
            with self.assertRaises(ValueError):f.process(event(bad,'step',distance=1))

    def test_radio_outlier_cannot_move_person_999_metres(self):
        s=replay([start(),event(1,'radio_fix',x=999.,y=999.,sigma=1.)])[-1]
        self.assertEqual((s.x,s.y),(0.,0.))
        self.assertIn('radio_outlier_rejected',s.diagnostics)

    def test_explicit_user_relocation_can_override_small_prior_variance(self):
        s=replay([start(),event(1,'fix',x=999.,y=999.,sigma=1.)])[-1]
        self.assertEqual((s.x,s.y),(999.,999.))
        self.assertEqual(s.position_variance,1.)

    def test_plausible_radio_observation_is_optional_bounded_correction(self):
        states=replay([start(),event(1,'step',distance=1),event(2,'radio_fix',x=.5,y=0.,sigma=1.)])
        self.assertGreater(states[-1].x,.5)
        self.assertLess(states[-1].x,1.)

    def test_known_limitation_rotating_phone_is_not_turning_person(self):
        baseline=replay([start(),event(1,'step',distance=5)])[-1]
        rotated=replay([start(),event(1,'gyro',yaw_rate=math.pi/2,dt=1),event(2,'step',distance=5)])[-1]
        self.assertAlmostEqual(math.hypot(rotated.x-baseline.x,rotated.y-baseline.y),math.sqrt(50))

    def test_ablation_reuses_identical_base_sensor_noise(self):
        from run_experiments import scenario
        baseline,_=scenario(42,())
        combined,_=scenario(42,('fix','radio','revisit'))
        kinds={'gyro','step','pressure'}
        self.assertEqual([e for e in baseline if e.kind in kinds],
                         [e for e in combined if e.kind in kinds])

    def test_stale_cached_pressure_cannot_shift_floor_after_late_fix(self):
        es=[pressure(0,0),start(),event(100,'fix',x=0.,y=0.,sigma=.2,floor=3),
            pressure(101,9),pressure(104,9)]
        states=replay(es)
        self.assertEqual(states[2].confirmed_floor,3)
        self.assertEqual(states[-1].confirmed_floor,3)
        self.assertIsNone(states[-1].estimated_floor)
        self.assertIn('floor_fix_without_fresh_pressure',states[-1].diagnostics)

    def test_absent_pressure_does_not_silently_bind_later_sample(self):
        states=replay([start(),pressure(100,9),pressure(104,9),pressure(107,12),pressure(110,12)])
        self.assertIsNone(states[-1].estimated_floor)
        self.assertEqual(states[-1].confirmed_floor,0)

    def test_new_explicit_fix_with_fresh_pressure_restores_floor_anchor(self):
        es=[start(),pressure(100,9),event(101,'fix',x=0.,y=0.,sigma=.2,floor=3),
            pressure(102,12),pressure(105,12)]
        s=replay(es)[-1]
        self.assertEqual(s.confirmed_floor,3)
        self.assertEqual(s.estimated_floor,4)

    def test_recent_receipt_does_not_hide_stale_acquisition_at_fix(self):
        es=[pressure(0,0),start(),pressure(99,9,age_s=2.9),
            event(100,'fix',x=0.,y=0.,sigma=.2,floor=3),pressure(101,9),pressure(104,9)]
        s=replay(es)[-1]
        self.assertIsNone(s.estimated_floor)
        self.assertEqual(s.confirmed_floor,3)

    def test_exact_three_second_pressure_age_can_bind_fix(self):
        es=[pressure(0,0),event(3,'fix',x=0.,y=0.,sigma=.2,floor=3),pressure(4,3),pressure(7,3)]
        s=replay(es)[-1]
        self.assertEqual(s.estimated_floor,4)

    def test_invalid_pressure_acquisition_age_rejected(self):
        for age in [-1,float('nan'),float('inf')]:
            with self.assertRaises(ValueError):replay([pressure(0,0,age_s=age)])

    def test_unknown_acquisition_age_is_not_assumed_fresh(self):
        es=[event(0,'pressure',hpa=1013.25),start(),pressure(1,3),pressure(4,3)]
        s=replay(es)[-1]
        self.assertIsNone(s.estimated_floor)
        self.assertEqual(s.confirmed_floor,0)
        self.assertIn('unknown_pressure_acquisition_age',s.diagnostics)

    def test_invalid_pressure_and_fix_are_rejected(self):
        for e in [event(0,'pressure',hpa=0),event(0,'pressure',hpa=float('nan')),
                  event(0,'fix',x=0,y=0,sigma=0)]:
            with self.assertRaises(ValueError):Fusion().process(e)


if __name__=='__main__':
    unittest.main(verbosity=2)
