#!/usr/bin/env python3
"""Authored rasters; deliberately no claim of real-world camera/FPR simulation."""
from __future__ import annotations
import argparse
from decimal import Decimal
import json
from pathlib import Path
import time
import cv2
import numpy as np
from estimator import QualifiedMonocularOdometry,V1_ROOT
from replay import base,source_hashes,save,PROTOCOL_SHA

import fixtures
CONFIGS={
 'nonplanar-rotation-0015':dict(planar=False,rotation=.0015,translation=0.,static=False,blank=False),
 'nonplanar-rotation-0030':dict(planar=False,rotation=.003,translation=0.,static=False,blank=False),
 'planar-rotation-0030':dict(planar=True,rotation=.003,translation=0.,static=False,blank=False),
 'planar-translation':dict(planar=True,rotation=0.,translation=.025,static=False,blank=False),
 'nonplanar-translation':dict(planar=False,rotation=0.,translation=.025,static=False,blank=False),
 'static':dict(planar=False,rotation=0.,translation=0.,static=True,blank=False),
 'blank':dict(planar=False,rotation=0.,translation=0.,static=True,blank=True),
}


def run(configuration):
    cv2.setNumThreads(1);cv2.setRNGSeed(504)
    world,patches=fixtures.scene(planar=configuration['planar'])
    estimator=QualifiedMonocularOdometry(fixtures.CAL);results=[];timings=[]
    for index in range(30):
        rotation,_=cv2.Rodrigues(np.array([0.,index*configuration['rotation'],0.]))
        image=fixtures.render(world,patches,index*configuration['translation'],rotation)
        if configuration['blank']:image[:]=0
        wall,cpu=time.perf_counter(),time.process_time()
        results.append(estimator.accept(str(Decimal('1')+Decimal(index)*Decimal('.03')),image,
            frame_id=str(index),epoch='authored',frame='authored-optical',
            clock_domain='authored-source-seconds',clock_semantics='authored-generated-timestamp'))
        timings.append(dict(wall_ms=(time.perf_counter()-wall)*1000,
                            process_cpu_ms=(time.process_time()-cpu)*1000))
    summary=base.summarize(results,timings)
    summary['false_translation_pose_queries']=sum(row['state']=='tracking' for row in results) if configuration['translation']==0. else None
    summary['metric_and_heading_always_unknown']=all(row['metric_position'] is None and row['walking_heading'] is None for row in results)
    return summary


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',type=Path,required=True);args=parser.parse_args()
    own=Path(__file__).resolve().parent
    if own.parent.parent in args.output.resolve().parents:raise ValueError('save outside checkout')
    if base.sha(own/'protocol.md')!=PROTOCOL_SHA:raise ValueError('protocol changed')
    before=source_hashes();outputs={name:run(config) for name,config in CONFIGS.items()}
    passed=all(row['false_translation_pose_queries'] in (None,0) for row in outputs.values())
    report=dict(schema='walkthu-monocular-v2-authored/v1',protocol_sha256=PROTOCOL_SHA,
                source_sha256=before,fixtures=outputs,parameters=CONFIGS,
                limitation='fixed-size/orientation raster patches with rounded centers; not physical simulator or real-world FPR',
                gates=dict(zero_translation_abstention=passed,source_unchanged=before==source_hashes()),
                method_qualified=False,metric_position=None,walking_heading=None)
    save(report,args.output);print(json.dumps(dict(output=str(args.output),sha256=base.sha(args.output),gates=report['gates'])))
    if not all(report['gates'].values()):raise SystemExit(1)


if __name__=='__main__':main()
