"""Fixed cached HARTH regression; labels are accessed only after all prediction passes."""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import datetime
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import time
import sys
from pipeline import MotionActivityAdmissionPipeline

HERE = Path(__file__).resolve().parent
FILES = {
 'S024': (16722098, 'a1788db2dc0b74b180575ea529fe6a78b704fbbea4a021cd3aea1fb22df30056'),
 'S025': (21695989, '1768410a124abc54df63971050463eca773fee4b36cc429c05aeed8f7867d5d6'),
 'S026': (18844878, 'f777c7594c717692a218ea5f01169552b2ee894ffc3ff6da09cca22407955877'),
 'S027': (15873565, '8a741a8502a3bed0250c54db0e36abc9cef8a145ca5b831b328b016c19b08251')}
METHODS = ['original50', 'timebin50', 'retained20']
LABELS = {1:'walking',2:'running',3:'shuffling',4:'upstairs',5:'downstairs',6:'standing',
          7:'sitting',8:'lying',13:'cycling_sitting',14:'cycling_standing',130:'cycling_sitting_inactive',140:'cycling_standing_inactive'}
POSITIVE = {1,2,4,5}
STATES = ['locomotion_candidate','stationary_candidate','unknown']
FILE_CAP = 32 * 1024 * 1024
TREE_CAP = 256 * 1024 * 1024


def sha(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as handle:
        while block := handle.read(1024*1024):
            digest.update(block)
    return digest.hexdigest()


def verify_method():
    frozen = json.loads((HERE/'source-freeze.json').read_text())
    if str(Path(sys.executable).resolve()) != frozen['interpreter_resolved'] or sha(Path(sys.executable).resolve()) != frozen['interpreter_sha256']:
        raise ValueError('Interpreter identity changed')
    for name, expected in frozen['files_sha256'].items():
        path = HERE/name
        if Path(name).is_absolute() or '..' in Path(name).parts or not path.resolve().is_relative_to(HERE.resolve()):
            raise ValueError('Owned source path escapes current checkout')
        if not path.is_file() or path.is_symlink() or sha(path) != expected:
            raise ValueError('Frozen method changed')
    references=frozen['reference_sources_sha256']
    if set(references)!={'experiments/activity-eligibility/activity.py', 'experiments/basalt-incremental-support/execution.py', 'experiments/basalt-vio-reactor/processes.py'}:
        raise ValueError('Exact transitive reference whitelist required')
    for name, expected in references.items():
        path=HERE.parents[1]/name
        if not path.resolve().is_relative_to(HERE.parents[1].resolve()) or path.is_symlink() or sha(path)!=expected:
            raise ValueError('Current imported reference source changed')
    return sha(HERE/'source-freeze.json')


def external(path):
    root = Path(path).resolve()
    if any((p/'.git').exists() for p in [root,*root.parents]):
        raise ValueError('All raw outputs must stay outside Git')
    root.mkdir(parents=True,exist_ok=True)
    return root


def capacity(root):
    total = 0
    for path in root.rglob('*'):
        if path.is_symlink():
            raise ValueError('Output symlink rejected')
        if path.is_file():
            size = path.stat().st_size
            if size > FILE_CAP:
                raise ValueError('Output file cap')
            total += size
    if total > TREE_CAP:
        raise ValueError('Output tree cap')
    return total


def rows(path, labels=False):
    origin = previous = None
    segment = 0
    with path.open(newline='') as source:
        reader = csv.DictReader(source)
        required = {'timestamp','back_x','back_y','back_z'} | ({'label'} if labels else set())
        if not required.issubset(reader.fieldnames or []):
            raise ValueError('Missing fixed source columns')
        for index, row in enumerate(reader):
            try:
                stamp = datetime.fromisoformat(row['timestamp'])
                if stamp.tzinfo is not None:
                    raise ValueError('No invented timezone conversion')
                origin = origin or stamp
                delta = stamp-origin
                ns = (delta.days*86400+delta.seconds)*1_000_000_000+delta.microseconds*1000
                if not 0 <= ns <= 2**63-1:
                    raise ValueError('Clock range')
            except (ValueError,TypeError,KeyError,OverflowError):
                ns = None
            try:
                xyz = [float(row[k])for k in ['back_x','back_y','back_z']]
                valid = all(math.isfinite(v)for v in xyz)
            except (ValueError,TypeError,KeyError,OverflowError):
                xyz, valid = None, False
            boundary = (ns is None or not valid or (previous is not None and (ns<=previous or ns-previous>40_000_000)))
            if boundary:
                segment += 1
            if ns is not None:
                previous = ns
            label = None
            if labels:
                try:
                    label = int(row['label'])
                except (ValueError,TypeError,KeyError):
                    pass
            # Labels/thigh never enter this event or any classifier state.
            event = {'source_clock':'harth-distributed-naive-calendar-relative',
                     'frame_id':'harth-lower-back-down-left-forward','epoch':path.stem,
                     'adapter_epoch':'identity','clock_kind':'distributed-recording',
                     'sample_index':index,'timestamp_ns':str(ns)if ns is not None else None,
                     'raw_timestamp':row.get('timestamp'),'source_domain_available_ns':str(ns)if ns is not None else None,
                     'derived_schedule_target_ns':None,'source_to_session_mapping':None,
                     'acceleration_unit':'g','gravity_included':True,'acceleration_g':xyz}
            yield event, {'index':index,'ns':ns,'source_segment':segment,'invalid':not valid or ns is None}, label


def compact(cue, current, legacy=False):
    provenance = cue.get('query_source_provenance')or{}
    used = cue.get('last_used_source_provenance')or{}
    target = str(current['ns'])if legacy and current['ns']is not None else cue.get('query_bin_end_ns')
    return {'k':'reference_query'if legacy else cue['query_kind'],'t':target,'i':current['index'],
            's':cue['state'],'r':cue['reason'],'seg':current['source_segment'],
            'n':cue.get('window_samples'),'u':current['index']if legacy else used.get('sample_index'),
            'ut':str(current['ns'])if legacy and current['ns']is not None else used.get('timestamp_ns'),
            'a':str(current['ns'])if legacy and current['ns']is not None else provenance.get('source_domain_available_ns'),'ae':provenance.get('adapter_epoch')}


def observe_interval(histogram, value):
    if type(value)is not int or value<0:
        raise ValueError('Invalid source-domain interval')
    key=str(value)
    histogram[key if key in histogram or len(histogram)<16 else 'other']+=1


def predict(path, folder, original_type, artifact_budget):
    methods = {'original50':original_type(),'timebin50':MotionActivityAdmissionPipeline(50),
               'retained20':MotionActivityAdmissionPipeline(20,derived_from_50hz=True)}
    handles = {name:(folder/(name+'.jsonl')).open('x')for name in METHODS}
    size = Counter();totals={name:Counter()for name in METHODS};reasons={name:Counter()for name in METHODS}
    raw_rows = invalid = 0
    previous_raw = previous_selected = None
    raw_intervals=Counter();selected_intervals=Counter();selection_schedule_lag=Counter();selection_raw_age=Counter()
    try:
        for event, current, _ in rows(path,labels=False):
            raw_rows += 1;invalid += current['invalid']
            if current['ns']is not None:
                if previous_raw is not None and previous_raw[0]==current['source_segment']:
                    observe_interval(raw_intervals,current['ns']-previous_raw[1])
                previous_raw=(current['source_segment'],current['ns'])
            legacy = {'source_clock':event['source_clock'],'frame_id':event['frame_id'],'epoch':event['epoch'],
                      'sample_index':event['sample_index'],'timestamp_ms':current['ns']/1e6 if current['ns']is not None else None,
                      'acceleration_unit':'g','gravity_included':True,'acceleration_g':event['acceleration_g']}
            for name, candidate in methods.items():
                if name=='original50':
                    value=candidate.accept(legacy)
                else:
                    packet=candidate.accept(event);value=packet['cue'];selected=packet.get('selection')
                    if selected is not None:
                        raw_ns=int(selected['timestamp_ns']);available=int(selected['source_domain_available_ns']);target=int(selected['derived_schedule_target_ns'])
                        if previous_selected is not None and previous_selected[0]==selected['adapter_epoch']:
                            observe_interval(selected_intervals,raw_ns-previous_selected[1])
                        previous_selected=(selected['adapter_epoch'],raw_ns)
                        observe_interval(selection_schedule_lag,available-target)
                        observe_interval(selection_raw_age,available-raw_ns)
                if value is None:
                    continue
                result = compact(value,current,legacy=name=='original50')
                line = json.dumps(result,separators=(',',':'),allow_nan=False)+'\n'
                size[name] += len(line.encode())
                if size[name]>FILE_CAP:
                    raise ValueError('Bounded decision file cap')
                artifact_budget['bytes'] += len(line.encode())
                if artifact_budget['bytes'] > TREE_CAP-FILE_CAP:
                    raise ValueError('Bounded combined output cap with metadata reserve')
                handles[name].write(line)
                totals[name][result['s']]+=1;reasons[name][result['r']]+=1
    finally:
        for handle in handles.values():
            handle.close()
    return {'raw_rows':raw_rows,'invalid_source_rows':invalid,
            'observed_source_intervals_ns':dict(raw_intervals),
            'retained20_observed_raw_intervals_ns':dict(selected_intervals),
            'retained20_available_minus_schedule_ns':dict(selection_schedule_lag),
            'retained20_available_minus_selected_raw_ns':dict(selection_raw_age),
            'methods':{name:{'outputs':sum(totals[name].values()),'all_output_states':dict(totals[name]),
                             'all_reasons':dict(reasons[name]),'file_bytes':size[name],
                             'sha256':sha(folder/(name+'.jsonl'))}for name in METHODS}}


def label_segments(path):
    segments = []
    for _, current, label in rows(path,labels=True):
        if current['ns']is None or current['invalid']:
            continue
        if not segments or segments[-1]['label']!=label or segments[-1]['seg']!=current['source_segment']:
            segments.append({'first':current['index'],'last':current['index'],'start':current['ns'],
                             'end':current['ns'],'label':label,'seg':current['source_segment']})
        else:
            segments[-1].update(last=current['index'],end=current['ns'])
    return segments


def score(path, segments):
    counts = defaultdict(Counter);excluded=Counter();targets={};cursor=0;queries=0;lag=Counter()
    with path.open()as source:
        for line in source:
            row=json.loads(line)
            if row['k']=='reset' or row['t']is None:
                excluded['not_scheduled_query']+=1;continue
            queries+=1;target=int(row['t'])
            while cursor<len(segments)and segments[cursor]['last']<row['i']:
                cursor+=1
            segment=segments[cursor]if cursor<len(segments)else None
            if row['k']=='completed_bin':
                key=(row['seg'],target)
                if key in targets:
                    raise ValueError('Duplicate scheduled source query')
                targets[key]=row['s']
            if row['a']is not None:
                delay=int(row['a'])-target
                if delay<0:
                    raise ValueError('Future target incorrectly scored as available')
                lag['count']+=1;lag['sum_ns']+=delay;lag['maximum_ns']=max(lag['maximum_ns'],delay)
            if segment is None or not segment['first']<=row['i']<=segment['last'] or segment['label']not in LABELS:
                excluded['unscorable_label']+=1
            elif segment['seg']!=row['seg']or not segment['start']<=target<=segment['end']:
                excluded['source_or_label_boundary']+=1
            elif target-segment['start']<1_000_000_000 or segment['end']-target<1_000_000_000:
                excluded['one_second_boundary_guard']+=1
            else:
                counts[str(segment['label'])][row['s']]+=1
    by_class={str(key):{'name':LABELS[key],'support':sum(counts[str(key)].values()),
                        **{state:counts[str(key)][state]for state in STATES}}for key in sorted(LABELS)}
    grouped={name:Counter()for name in ['positive','negative']}
    for label,value in counts.items():
        grouped['positive'if int(label)in POSITIVE else'negative'].update(value)
    return {'scheduled_queries':queries,'excluded':dict(excluded),'by_class':by_class,
            'grouped':{name:{'support':sum(value.values()),**{state:value[state]for state in STATES}}for name,value in grouped.items()},
            'source_domain_query_availability':dict(lag)},targets


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--cache',required=True);parser.add_argument('--external',required=True)
    args=parser.parse_args();receipt=HERE/'results/public-replay.json'
    if receipt.exists():
        history=HERE/'results/history';history.mkdir(exist_ok=True)
        (history/('public-replay-'+str(time.time_ns())+'.json')).write_bytes(receipt.read_bytes())
    result={'status':'pending','passed':False,'predictions_complete_before_label_access':False,'subjects':{},'native_qualified_positions':0}
    def save():
        temporary=receipt.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n');temporary.replace(receipt)
    save();started=time.monotonic()
    try:
        root=external(args.external)
        result['source_freeze_sha256']=verify_method();save()
        controls=json.loads((HERE/'results/execution-controls.json').read_text())
        if controls.get('passed')is not True or controls.get('no_child_running')is not True or controls.get('within_budget')is not True or controls.get('source_freeze_sha256')!=result['source_freeze_sha256']:
            raise ValueError('Successful frozen authored controls required before data access')
        result['controls_receipt_sha256']=sha(HERE/'results/execution-controls.json')
        cache=Path(args.cache).resolve()
        if cache!=Path('/workspace/scratch/harth-activity-data'):
            raise ValueError('Exact permitted cache required')
        if sum(size for size,_ in FILES.values())>90_000_000:
            raise ValueError('Input budget')
        for subject,(size,digest)in FILES.items():
            path=cache/(subject+'.csv')
            if path.is_symlink()or not path.is_file()or path.stat().st_size!=size or sha(path)!=digest:
                raise ValueError('Checksummed licensed input changed')
        original=HERE.parent/'activity-eligibility/activity.py'
        spec=importlib.util.spec_from_file_location('immutable_fifty_hz_reference',original)
        module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
        run=root/('run-'+str(time.time_ns()));run.mkdir()
        result.update(run_directory=str(run),inputs={name:{'bytes':size,'sha256':digest}for name,(size,digest)in FILES.items()});save()
        artifact_budget={'bytes':capacity(root)}
        for subject in FILES:
            folder=run/subject;folder.mkdir()
            result['subjects'][subject]=predict(cache/(subject+'.csv'),folder,module.ActivityEligibility,artifact_budget)
            capacity(root);save()
        result['predictions_complete_before_label_access']=True;save()
        for subject in FILES:
            segments=label_segments(cache/(subject+'.csv'));scores={};targets={}
            for method in METHODS:
                scores[method],targets[method]=score(run/subject/(method+'.jsonl'),segments)
            left,right=targets['timebin50'],targets['retained20'];shared=set(left)&set(right)
            paired={'matched_queries':len(shared),'fifty_only':len(set(left)-set(right)),
                    'twenty_only':len(set(right)-set(left)),
                    'state_disagreements':sum(left[k]!=right[k]for k in shared)}
            result['subjects'][subject].update(split='diagnostic'if subject in ['S024','S025']else'original-heldout-regression',
                                               scores=scores,paired_timebin50_retained20=paired)
            save()
        pooled={split:{method:defaultdict(Counter)for method in METHODS}for split in ['diagnostic','original-heldout-regression']}
        for value in result['subjects'].values():
            for method,entry in value['scores'].items():
                for label,counts in entry['by_class'].items():
                    pooled[value['split']][method][label].update({state:counts[state]for state in STATES})
        result['pooled_by_class']={split:{method:{label:{'support':sum(counts.values()),**{state:counts[state]for state in STATES}}for label,counts in classes.items()}for method,classes in methods.items()}for split,methods in pooled.items()}
        if result['source_freeze_sha256']!=verify_method():
            raise ValueError('Method changed')
        for subject,(size,digest)in FILES.items():
            if sha(cache/(subject+'.csv'))!=digest:
                raise ValueError('Input changed during execution')
        capacity(root);result.update(status='complete',passed=True,source_unchanged=True,
          evidence_limits=['Known body-mounted regression subjects; no fresh independent validation',
                           'Derived20Hz from distributed50Hz, not measured phone20Hz',
                           'Activity is not walking, carry, heading, displacement, position or floor proof'])
    except Exception as error:
        result.update(status='failed',passed=False,failure_type=type(error).__name__,failure=str(error))
    finally:
        result['wall_s']=time.monotonic()-started;save()
    print(json.dumps({key:result.get(key)for key in ['status','passed','wall_s','predictions_complete_before_label_access']}))
    return 0 if result['passed']else 1


if __name__=='__main__':
    raise SystemExit(main())
