#!/usr/bin/env python3
"""Bounded read-only development/heldout replay with independent final scorer."""
from __future__ import annotations
import argparse
from collections import Counter
from decimal import Decimal
import hashlib
import importlib.util
import json
from pathlib import Path
import platform
import sys
import time
import cv2
import numpy as np
from estimator import QualifiedMonocularOdometry,V1_ROOT,V1_SHA,v1

PROTOCOL_SHA='b1649bd771f5a24845557af7645a2fd4a10920d62f09b452a81f5fdb0d149a78'
V1_REPLAY_SHA='40180dfa05fd58fb0349d0ecbafa3deb755b7792e18d28c43cfe4964ef40e2ac'
if hashlib.sha256((V1_ROOT/'replay.py').read_bytes()).hexdigest()!=V1_REPLAY_SHA:
    raise RuntimeError('frozen v1 scorer/acquisition helper changed')
sys.path.insert(0,str(V1_ROOT))
spec=importlib.util.spec_from_file_location('walkthu_monocular_v1_replay',V1_ROOT/'replay.py')
base=importlib.util.module_from_spec(spec);sys.modules[spec.name]=base;spec.loader.exec_module(base)
base.SOURCES['xyz']=dict(directory='rgbd_dataset_freiburg1_xyz',archive_bytes=448204271,
                        archive_sha256='a0236d97b8c30cd93b653656d2b6c293ff7c982a4130ef2a1a8beecdb124ef98',
                        k=list(base.SOURCES['desk']['k']),distortion=list(base.SOURCES['desk']['distortion']))


def source_hashes():
    own=Path(__file__).resolve().parent
    return {p.name:base.sha(p) for p in own.glob('*.py')}


def run(rows,sequence,deadline,estimator_type=QualifiedMonocularOdometry):
    cv2.setNumThreads(1);cv2.setRNGSeed(504)
    cal=base.calibration(sequence);estimator=estimator_type(cal)
    results,timings=[],[]
    for raw,path,frame_id in rows:
        if time.monotonic()>=deadline:break
        gray=cv2.imread(str(path),cv2.IMREAD_GRAYSCALE)
        if gray is not None and np.any(cal.distortion):
            gray=cv2.undistort(gray,cal.matrix,cal.distortion,None,cal.matrix)
        wall,cpu=time.perf_counter(),time.process_time()
        results.append(estimator.accept(raw,gray,frame_id=frame_id,epoch='tum-'+sequence,
            frame='tum-'+sequence+'-rgb-undistorted',clock_domain='tum.rgb.unix-seconds',
            clock_semantics='publisher-image-timestamp'))
        timings.append(dict(wall_ms=(time.perf_counter()-wall)*1000,
                            process_cpu_ms=(time.process_time()-cpu)*1000))
    return results,timings


def summary(results,timings,requested):
    if not results:
        return dict(processed_queries=0,requested_queries=requested,unprocessed_queries=requested,
                    status='not-executed-budget-exhausted',states={},reasons={},metric_position=None)
    result=base.summarize(results,timings)
    result.update(processed_queries=len(results),requested_queries=requested,
                  unprocessed_queries=requested-len(results),
                  status='complete' if len(results)==requested else 'partial-budget-exhausted')
    return result


def save(report,path):
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(report,indent=2,sort_keys=True,allow_nan=False)+'\n')


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--cache',type=Path,required=True)
    parser.add_argument('--xyz-cache',type=Path,required=True);parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args();own=Path(__file__).resolve().parent
    if own.parent.parent in args.output.resolve().parents:raise ValueError('write aggregates outside checkout')
    if base.sha(own/'protocol.md')!=PROTOCOL_SHA:raise ValueError('frozen protocol changed')
    before=source_hashes()
    report=dict(schema='walkthu-monocular-v2/v1',protocol_sha256=PROTOCOL_SHA,source_sha256=before,
                v1_dependency_sha256=dict(odometry=V1_SHA,replay=V1_REPLAY_SHA),
                runtime=dict(python=platform.python_version(),numpy=np.__version__,opencv=cv2.__version__,
                             opencv_threads=1,rng_seed=504),
                method_qualified=False,metric_scale='unknown-arbitrary-unit',metric_position=None,
                walking_heading=None,depth_used=False,truth_used_by_estimator=False,
                frame_limit_per_sequence=180,real_replay_wall_budget_s=300,sequences={})
    pending=[]
    # Verification reads only hashes/index; truth coordinates stay opaque bytes.
    try:
        for sequence in ('desk','planar','xyz'):
            cache=args.xyz_cache if sequence=='xyz' else args.cache
            rows,truth,inputs=base.verified_inputs(cache.resolve(),sequence)
            pending.append((sequence,rows[:180],truth,inputs))
        start=time.monotonic();deadline=start+300
        generated=[]
        for sequence,rows,truth,inputs in pending:
            results,timings=run(rows,sequence,deadline)
            row=dict(role='heldout-for-monocular-v2' if sequence=='xyz' else 'known-development-regression',
                     inputs=inputs,generation=summary(results,timings,len(rows)))
            report['sequences'][sequence]=row
            generated.append((sequence,results,truth))
            print(json.dumps(dict(sequence=sequence,processed=len(results),states=dict(Counter(r['state'] for r in results)))),flush=True)
        for sequence,rows,truth,inputs in pending[:2]:
            baseline,timing=run(rows,sequence,deadline,v1.MonocularOdometry)
            report['sequences'][sequence]['matched_v1_prefix']=summary(baseline,timing,len(rows))
        report['real_replay_elapsed_s']=time.monotonic()-start
        # No causal estimator runs after truth rows are parsed.
        for sequence,results,truth in generated:
            report['sequences'][sequence]['independent_scorer']=base.score_after_generation(results,truth)
        completed=all(row['generation']['unprocessed_queries']==0 for row in report['sequences'].values())
        baselines_complete=all(report['sequences'][s]['matched_v1_prefix']['unprocessed_queries']==0 for s in ('desk','planar'))
        report['gates']=dict(source_unchanged=before==source_hashes(),requested_real_replays_complete=completed,
                             matched_development_v1_prefixes_complete=baselines_complete)
        save(report,args.output)
        print(json.dumps(dict(output=str(args.output),sha256=base.sha(args.output),gates=report['gates'])),flush=True)
        if not all(report['gates'].values()):raise SystemExit(2)
    except Exception as error:
        report['execution_error']=dict(type=type(error).__name__,message=str(error))
        report['gates']=dict(execution_completed=False,source_unchanged=before==source_hashes())
        save(report,args.output)
        raise


if __name__=='__main__':main()
