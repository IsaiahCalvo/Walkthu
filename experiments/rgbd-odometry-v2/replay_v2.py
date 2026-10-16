"""Frozen v2 regression/untouched test runner; raw coordinates never leave local memory."""
import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import platform
import time
import cv2
import numpy as np
from baseline import acquisition, replay, v1, PINS
from candidate import CONFIG, RGBDOdometryV2
from acquire_xyz import acquire as acquire_xyz


def run(root, sequence, control, deadline):
    rgb = replay.stream_index(root, 'rgb.txt', strict=False)
    depth = replay.stream_index(root, 'depth.txt')
    clocks = [row[0] for row in depth]
    candidate = RGBDOdometryV2(sequence)
    outputs, timings, frozen = [], [], None
    for index, (clock, raw, path) in enumerate(rgb):
        if time.monotonic() > deadline:
            break
        gray = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE) if path and path.is_file() else None
        if frozen is None and gray is not None:frozen=gray.copy()
        if control == 'frozen-first-rgb':gray=frozen
        j = v1.nearest_past(clocks, clock, 40_000_000) if clock is not None else None
        depth_raw, image = (None, None) if j is None else (depth[j][1], cv2.imread(str(depth[j][2]), cv2.IMREAD_UNCHANGED))
        started=time.perf_counter()
        result=candidate.accept(raw,gray,depth_raw,image)
        timings.append((time.perf_counter()-started)*1000)
        result.update(source_rgb_index=index,indexed_rgb_timestamp=raw,control=control)
        outputs.append(result)
    summary=replay.summarize(outputs,timings)
    summary.update(source_queries=len(rgb),unprocessed_due_to_compute_budget=len(rgb)-len(outputs),
        tracking_availability_all_source_queries=summary['states'].get('tracking',0)/len(rgb) if rgb else None,
        relocalization_candidates=sum(bool(row.get('relocalization_candidate'))for row in outputs),
        automatic_relocalizations=0,
        metric_tracking_without_current_depth=sum(row['state']=='tracking'and row['current_depth_status']!='available'for row in outputs),
        current_depth_statuses=dict(Counter(row['current_depth_status']for row in outputs)))
    return outputs,summary


def origin_qualification(outputs, truth):
    origins = [row for row in outputs if row['reason'] == 'new-source-epoch-origin']
    clocks = [row[0] for row in truth]
    evidence = []
    for row in origins:
        clock = v1.timestamp_ns(row['origin_rgb_timestamp'])
        past = v1.nearest_past(clocks, clock, 20_000_000)
        evidence.append(dict(segment=row['segment'], source_rgb_index=row['source_rgb_index'],
            eligible_past_ground_truth_anchor=past is not None,
            past_anchor_age_ms=(clock-clocks[past])/1e6 if past is not None else None,
            first_ground_truth_relative_to_origin_ms=(clocks[0]-clock)/1e6 if clocks else None))
    return evidence


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache',required=True);parser.add_argument('--xyz-cache',required=True)
    parser.add_argument('--output',required=True);parser.add_argument('--budget-seconds',type=float,default=600)
    args=parser.parse_args()
    if not 0<args.budget_seconds<=600:raise ValueError('Compute budget must be <=600s')
    here=Path(__file__).parent
    files=list(here.glob('*.py'))+[here/'protocol.md',here/'xyz-source.json']
    hashes={file.name:acquisition.sha256(file)for file in files}
    xyz=acquire_xyz(args.xyz_cache)
    pin=json.loads((here/'xyz-source.json').read_text())
    if xyz['archive_sha256']!=pin['archive_sha256']:raise ValueError('Untouched source pin mismatch')
    data={}
    for sequence in ['desk','planar']:
        metadata=acquisition.acquire(args.cache,sequence)
        data[sequence]=(Path(args.cache)/(sequence+'-extracted')/acquisition.SOURCES[sequence]['directory'],metadata)
    data['xyz']=(Path(args.xyz_cache)/'xyz-extracted'/xyz['directory'],xyz)
    deadline=time.monotonic()+args.budget_seconds
    results={}
    for sequence,(root,metadata)in data.items():
        controls={}
        for control in ['unaltered','frozen-first-rgb']:
            started=time.perf_counter()
            outputs,summary=run(root,sequence,control,deadline)
            # Truth is opened only after estimator outputs are complete.
            truth=replay.ground_truth(root/'groundtruth.txt')
            summary['score']=replay.score(outputs,truth)
            summary['origin_qualification']=origin_qualification(outputs,truth)
            summary['wall_s']=time.perf_counter()-started
            controls[control]=summary
            print(json.dumps({'sequence':sequence,'control':control,'states':summary['states'],
                'unprocessed':summary['unprocessed_due_to_compute_budget']}),flush=True)
        results[sequence]={'tier':'untouched-test'if sequence=='xyz'else'known-v1-regression',
            'archive_sha256':metadata['archive_sha256'],'archive_bytes':metadata.get('bytes',metadata.get('source',{}).get('bytes')),
            'ground_truth_sha256':acquisition.sha256(root/'groundtruth.txt'),'controls':controls}
    if any(acquisition.sha256(here/name)!=digest for name,digest in hashes.items()):raise RuntimeError('Source changed during replay')
    output={'schema_version':1,'protocol':CONFIG,'v1_dependency_sha256':PINS,'implementation_sha256':hashes,
        'runtime':{'python':platform.python_version(),'opencv':cv2.__version__,'numpy':np.__version__,
                   'opencv_threads':cv2.getNumThreads(),'opencl_enabled':cv2.ocl.useOpenCL()},
        'budget_seconds':args.budget_seconds,'results':results,
        'limits':['Known desk/planar regressions are not independent validation',
                  'Candidates remain unknown; no oracle restart or automatic relocalization',
                  'First-origin-only past20ms scoring, no future anchor or fitted endpoint',
                  'Changed pixels do not prove capture freshness; legitimate identical images can be rejected',
                  'No phone/up/floor/walking-heading/map-position qualification']}
    path=Path(args.output);path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(output,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':main()
