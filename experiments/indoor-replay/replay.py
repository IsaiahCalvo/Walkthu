#!/usr/bin/env python3
"""Free local/cloud replay lab: no credentials, paid SDKs or phone required."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import statistics
import urllib.request

from baseline import evaluate
from loaders import load_ipin, load_iphone
from scenarios import perturb, synthetic

URL = 'https://zenodo.org/api/records/17087349/files/2025_IPIN_Competition_Track03.zip/content'
MD5 = 'e2d7c6101e9565d857abf228d52c93f4'
SCENARIOS = ('clean','no_pressure','dropout','pressure_drift','random_loss')


def diagnostics(recording):
    groups = defaultdict(list)
    for event in recording.events:
        groups[event.kind].append(event)
    streams = {}
    for kind, rows in sorted(groups.items()):
        receipt = [e.received_time for e in rows if e.received_time is not None]
        native = [e.native_time for e in rows if e.native_time is not None]
        deltas = [b-a for a,b in zip(native,native[1:]) if b>a]
        streams[kind] = {
            'records':len(rows), 'first_receipt_s':min(receipt) if receipt else None,
            'last_receipt_s':max(receipt) if receipt else None,
            'largest_receipt_gap_s':max((b-a for a,b in zip(receipt,receipt[1:])),default=None),
            'median_positive_native_dt_s':statistics.median(deltas) if deltas else None,
            'nonincreasing_native_steps':sum(b<=a for a,b in zip(native,native[1:])),
            'native_clock_preserved':bool(native),
        }
    return {'source':recording.metadata['source'], 'observations':len(recording.events),
            'duration_s':recording.events[-1].t-recording.events[0].t if recording.events else 0,
            'streams':streams, 'references':len(recording.references),
            'note':'summary only: no raw radio IDs, checkpoint text or coordinates exported'}


def floor_svg(results):
    colors = ['#2563eb','#db2777']
    evaluations = [s for run in results.values() for s in run['evaluations']]
    ts = [s['t'] for s in evaluations]
    floors = [f for s in evaluations for f in (s['floor'],s['floor_truth']) if f is not None]
    if not ts or not floors:
        return '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="80"><text x="15" y="35">No reference floor labels: accuracy unavailable.</text></svg>'
    lo, hi = min(floors)-0.5, max(floors)+0.5
    def xy(t,f):
        return 60+(t-min(ts))/max(1,max(ts)-min(ts))*600, 260-(f-lo)/(hi-lo)*200
    out = ['<svg xmlns="http://www.w3.org/2000/svg" width="760" height="340" viewBox="0 0 760 340">',
           '<rect width="760" height="340" fill="white"/>',
           '<text x="20" y="25">Sparse reference-point floor estimates (not continuous ground truth)</text>']
    for f in range(int(lo)+1,int(hi)+1):
        _,y=xy(min(ts),f)
        out.append(f'<path d="M60 {y} H660" stroke="#ddd"/><text x="25" y="{y+5}">{f}</text>')
    for i,(name,run) in enumerate(results.items()):
        color=colors[i%len(colors)]
        out.append(f'<text x="60" y="{295+i*18}" fill="{color}">{name}</text>')
        for s in run['evaluations']:
            x,y=xy(s['t'],s['floor_truth'])
            if i==0:
                out.append(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="6" fill="none" stroke="black"/>')
            if s['floor'] is not None:
                x,y=xy(s['t'],s['floor'])
                out.append(f'<circle cx="{x+i*3:.2f}" cy="{y:.2f}" r="3" fill="{color}"/>')
    out.append('</svg>')
    return ''.join(out)


def run_suite(recording, floor_height_m):
    count = len(recording.references)
    # Two later simulated confirmations at known, explicit reference timestamps.
    later = sorted({count//3,2*count//3}-{0}) if count>1 else []
    suite = {}
    for scenario in SCENARIOS:
        altered = perturb(recording,scenario)
        suite[scenario] = {
            'first_fix_only':evaluate(altered, floor_height_m=floor_height_m),
            'two_later_explicit_fixes':evaluate(altered,later,floor_height_m),
        }
    return suite


def obtain(path, download):
    if path:
        return Path(path)
    target=Path.home()/'.cache'/'walkthu-indoor-replay'/'ipin2025-track3.zip'
    if not target.exists():
        if not download:
            raise SystemExit('Supply --ipin PATH or --download-ipin (free 148 MB public dataset), or use --synthetic-only.')
        target.parent.mkdir(parents=True,exist_ok=True)
        partial=target.with_suffix('.part')
        urllib.request.urlretrieve(URL,partial)
        digest=hashlib.md5(partial.read_bytes()).hexdigest()
        if digest!=MD5:
            raise ValueError('Public download checksum mismatch; partial file not accepted')
        partial.replace(target)
    if hashlib.md5(target.read_bytes()).hexdigest()!=MD5:
        raise ValueError('Cached public dataset checksum mismatch')
    return target


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ipin',help='Downloaded original ZIP or one raw IPIN log')
    parser.add_argument('--member',default='IPIN2025_T3_TrainingTrial23_session01_SA52.txt')
    parser.add_argument('--download-ipin',action='store_true')
    parser.add_argument('--scoring-trial',choices=('03','04'),help='Use a long scoring log with its separately held-out reference CSV')
    parser.add_argument('--iphone',help='Optional local owner JSON; never uploaded or copied')
    parser.add_argument('--synthetic-only',action='store_true')
    parser.add_argument('--floor-height-m',type=float,default=3.5)
    parser.add_argument('--output',default='/tmp/walkthu-indoor-replay')
    args=parser.parse_args()
    out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
    result={'warning':'Diagnostic baselines, not evidence of deployable positioning accuracy.',
            'synthetic':run_suite(synthetic(),3.5)}
    if not args.synthetic_only:
        member = f'IPIN2025_T3_ScoringTrial{args.scoring_trial}' + ('sorted.txt' if args.scoring_trial == '04' else '.txt') if args.scoring_trial else args.member
        reference = f'GT_IPIN2025_T3_ScoringTrial{args.scoring_trial}.csv' if args.scoring_trial else None
        recording=load_ipin(obtain(args.ipin,args.download_ipin),member,reference)
        result['ipin']={'diagnostics':diagnostics(recording),
                        'raw_log_sha256':recording.metadata['sha256'],
                        'assumptions':{'floor_height_m':args.floor_height_m,'step_length_m':0.7,
                                       'walk_heading':'unknown; no x/y trajectory fabricated',
                                       'fixes':'simulated explicit confirmations, not automatic corrections'},
                        'suite':run_suite(recording,args.floor_height_m)}
        (out/'ipin-floors.svg').write_text(floor_svg(result['ipin']['suite']['clean']))
    if args.iphone:
        phone=load_iphone(args.iphone)
        result['iphone']={'diagnostics':diagnostics(phone),
                           'evaluation':evaluate(phone)['summary'],
                           'note':'No ground truth or physical starting fix supplied; no accuracy score.'}
    # Internal raw payloads and metadata clock values are intentionally excluded.
    (out/'results.json').write_text(json.dumps(result,indent=2,allow_nan=False))
    (out/'synthetic-floors.svg').write_text(floor_svg(result['synthetic']['clean']))
    lines=['# Replay results','','Synthetic scenarios are unit/failure checks, not field accuracy.','',
           '| Dataset/scenario | Policy | Correct floors | Wrong | Unknown | XY unknown |',
           '| --- | --- | ---: | ---: | ---: | ---: |']
    suites={'synthetic':result['synthetic']}
    if 'ipin' in result:
        suites['IPIN']=result['ipin']['suite']
    for dataset,suite in suites.items():
        for scenario,runs in suite.items():
            for policy,run in runs.items():
                s=run['summary']
                lines.append(f"| {dataset}/{scenario} | {policy} | {s.get('floor_correct')} | {s.get('floor_wrong')} | {s.get('floor_unknown')} | {s.get('position_unknown')} |")
    (out/'results.md').write_text('\n'.join(lines)+'\n')
    print(json.dumps({'output':str(out),'datasets':list(suites),
                      'ipin_clean':result.get('ipin',{}).get('suite',{}).get('clean',{}).get('first_fix_only',{}).get('summary'),
                      'iphone_ground_truth':False if args.iphone else None},indent=2))


if __name__=='__main__':
    main()
