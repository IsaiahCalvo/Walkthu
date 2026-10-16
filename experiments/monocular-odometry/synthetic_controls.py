#!/usr/bin/env python3
"""Retain authored raster counterexamples; these are not a physical simulator."""
from __future__ import annotations
import argparse
from decimal import Decimal
import json
from pathlib import Path
import time
import cv2
import numpy as np
from odometry import MonocularOdometry
from replay import sha, summarize
from test_odometry import CAL, scene, render

FIXTURES = {
    'nonplanar-rotation-0015': dict(planar=False, rotation_step=.0015, translation_step=0.),
    'nonplanar-rotation-0030': dict(planar=False, rotation_step=.0030, translation_step=0.),
    'planar-rotation-0030': dict(planar=True, rotation_step=.0030, translation_step=0.),
    'planar-translation-0025': dict(planar=True, rotation_step=0., translation_step=.025),
}


def run_fixture(configuration):
    cv2.setNumThreads(1);cv2.setRNGSeed(504)
    world, patches = scene(planar=configuration['planar'])
    estimator = MonocularOdometry(CAL)
    results, timings = [], []
    for index in range(30):
        rotation, _ = cv2.Rodrigues(np.array([0.,index*configuration['rotation_step'],0.]))
        image = render(world,patches,index*configuration['translation_step'],rotation)
        start, cpu_start = time.perf_counter(), time.process_time()
        result = estimator.accept(str(Decimal('1')+Decimal(index)*Decimal('.03')), image,
                                  frame_id=str(index), epoch='authored-fixture',
                                  frame='authored-optical-camera', clock_domain='authored-source-seconds',
                                  clock_semantics='synthetic-generated-timestamp')
        results.append(result)
        timings.append(dict(wall_ms=(time.perf_counter()-start)*1000,
                            process_cpu_ms=(time.process_time()-cpu_start)*1000))
    summary = summarize(results,timings)
    initializations = sum(row['reason']=='essential-initialized' for row in results)
    summary['initializations'] = initializations
    summary['metric_position_always_unknown'] = all(row['metric_position'] is None for row in results)
    summary['walking_heading_always_unknown'] = all(row['walking_heading'] is None for row in results)
    if configuration['translation_step'] == 0.:
        summary['authored_zero_translation_false_bootstraps'] = initializations
        summary['zero_translation_bootstrap_gate_pass'] = initializations == 0
    return summary


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();root=Path(__file__).resolve().parent
    if root.parent.parent in args.output.resolve().parents:
        raise ValueError('write experiment output outside checkout')
    outcomes={name:run_fixture(configuration) for name,configuration in FIXTURES.items()}
    passed=all(row.get('zero_translation_bootstrap_gate_pass',True) for row in outcomes.values())
    report=dict(schema='walkthu-monocular-authored-controls/v1', fixtures=outcomes,
                fixture_parameters=FIXTURES,
                limitations='rounded patch centers and fixed raster patch sizes/orientation; NOT physically validated camera simulation or real-world FPR',
                source_sha256={p.name:sha(p) for p in root.glob('*.py')},
                gate=dict(rotation_only_abstention_pass=passed),
                no_threshold_retuning=True,physical_phone_qualification=False)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n')
    print(json.dumps(dict(output=str(args.output),sha256=sha(args.output),rotation_only_abstention_pass=passed)))
    if not passed:raise SystemExit(1)  # Retain and surface the failing eligibility evidence.


if __name__=='__main__':main()
