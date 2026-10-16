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
from admission import exact_ns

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


SCOPE_KEYS = ['source_clock', 'frame_id', 'epoch', 'adapter_epoch', 'clock_kind']


def scope(provenance):
    return None if not provenance else [provenance.get(key) for key in SCOPE_KEYS]


def compact(cue, current, legacy=False):
    provenance = cue.get('source_provenance') if legacy else cue.get('query_source_provenance')
    provenance = provenance or {}
    if legacy and provenance:
        provenance = {**provenance, 'adapter_epoch': 'identity', 'clock_kind': 'distributed-recording'}
    used = provenance if legacy else (cue.get('last_used_source_provenance') or {})
    first = cue.get('first_used_source_provenance') or {}
    query_scope = scope(provenance)
    encode = lambda value: 0 if scope(value) == query_scope and query_scope is not None else scope(value)
    target = str(current['ns']) if legacy and current['ns'] is not None else cue.get('query_bin_end_ns')
    return {'k': 'reference_query' if legacy else cue['query_kind'], 't': target, 'i': current['index'],
            's': cue['state'], 'r': cue['reason'], 'seg': current['source_segment'],
            'cs': cue['source_segment'], 'qs': query_scope, 'us': encode(used), 'fs': encode(first),
            'w0': cue.get('window_start_ns'), 'w1': cue.get('window_end_ns'),
            'n': cue.get('window_samples'), 'fi': first.get('sample_index'), 'ft': first.get('timestamp_ns'),
            'u': current['index'] if legacy else used.get('sample_index'),
            'ut': str(current['ns']) if legacy and current['ns'] is not None else used.get('timestamp_ns'),
            'qt': str(current['ns']) if legacy and current['ns'] is not None else provenance.get('timestamp_ns'),
            'a': str(current['ns']) if legacy and current['ns'] is not None else provenance.get('source_domain_available_ns')}


def decoded_scope(value, query=None):
    if type(value) is int and value == 0 and query is not None:
        return query
    if type(value) is not list or len(value) != 5 or any(type(v) is not str or not v.strip() or len(v) > 128 for v in value):
        raise ValueError('Exact bounded source scope required')
    return tuple(value)


def paired_window_identity(row):
    query_scope = decoded_scope(row['qs'])
    if query_scope[4] not in {'distributed-recording', 'native-source'}:
        raise ValueError('Unqualified clock cannot claim an actual measured window')
    if type(row['cs']) is not int or row['cs'] < 0 or type(row['seg']) is not int or row['seg'] < 0:
        raise ValueError('Explicit candidate and raw continuity segments required')
    target, query = exact_ns(row['t']), exact_ns(row['qt'])
    if target > query or (row['a'] is not None and exact_ns(row['a']) < query):
        raise ValueError('Query cannot consume a future source sample')
    if row['w0'] is None and row['w1'] is None:
        if row['s'] != 'unknown':
            raise ValueError('Startup without full window must stay unknown')
        return None
    start, end = exact_ns(row['w0']), exact_ns(row['w1'])
    if end - start != 4_000_000_000 or target != end:
        raise ValueError('Exact complete four-second window required')
    first_scope = decoded_scope(row['fs'], query_scope)
    used_scope = decoded_scope(row['us'], query_scope)
    if first_scope != query_scope or used_scope != query_scope:
        raise ValueError('Query/window first/last source scope mismatch')
    if any(type(row[k]) is not int or row[k] < 0 for k in ['fi', 'u', 'i']):
        raise ValueError('Exact used-source row identities required')
    first, last = exact_ns(row['ft']), exact_ns(row['ut'])
    if not row['fi'] <= row['u'] <= row['i'] or not start <= first <= last < end:
        raise ValueError('Used source samples do not belong to scored window')
    # Adapter epochs and actual used indices differ by method; raw scope/window must match.
    return (row['seg'], query_scope[0], query_scope[1], query_scope[2], query_scope[4], start, end, target)


def paired_summary(left, right):
    shared = set(left) & set(right)
    coarse_left = {(key[0], key[-1]) for key in left}
    coarse_right = {(key[0], key[-1]) for key in right}
    shared_coarse = {(key[0], key[-1]) for key in shared}
    return {'matched_queries': len(shared), 'fifty_only': len(set(left)-set(right)),
            'twenty_only': len(set(right)-set(left)),
            'same_query_different_window_or_scope': len((coarse_left & coarse_right)-shared_coarse),
            'state_disagreements': sum(left[key] != right[key] for key in shared)}


def observe_interval(histogram, value):
    if type(value)is not int or value<0:
        raise ValueError('Invalid source-domain interval')
    key=str(value)
    histogram[key if key in histogram or len(histogram)<16 else 'other']+=1


def predict(path, folder, original_type, artifact_budget):
    methods = {'original50':original_type(),'timebin50':MotionActivityAdmissionPipeline(50),
               'retained20':MotionActivityAdmissionPipeline(20,derived_from_50hz=True)}
    handles = {name:(folder/(name+'.jsonl')).open('x')for name in METHODS}
    handles['evaluation-slots']=(folder/'evaluation-slots.jsonl').open('x')
    size = Counter();totals={name:Counter()for name in METHODS};reasons={name:Counter()for name in METHODS}
    def write_line(name, value):
        line=json.dumps(value,separators=(',',':'),allow_nan=False)+'\n';length=len(line.encode())
        size[name]+=length;artifact_budget['bytes']+=length
        if size[name]>FILE_CAP or artifact_budget['bytes']>TREE_CAP-FILE_CAP:
            raise ValueError('Bounded decision/combined output cap with metadata reserve')
        handles[name].write(line)
    raw_rows = invalid = 0
    previous_raw = previous_selected = None
    previous_all_ns=minimum_ns=maximum_ns=None;raw_gap_count=raw_gap_sum=raw_nonincreasing=0
    adapter_resets={name:Counter()for name in METHODS}
    evaluation_anchor=evaluation_segment=evaluation_target=None;evaluation_count=0
    raw_intervals=Counter();selected_intervals=Counter();selection_schedule_lag=Counter();selection_raw_age=Counter()
    try:
        for event, current, _ in rows(path,labels=False):
            raw_rows += 1;invalid += current['invalid']
            if current['ns']is not None:
                if previous_all_ns is not None:
                    delta=current['ns']-previous_all_ns
                    if delta<=0:raw_nonincreasing+=1
                    elif delta>40_000_000:raw_gap_count+=1;raw_gap_sum+=delta
                previous_all_ns=current['ns']
                minimum_ns=current['ns']if minimum_ns is None else min(minimum_ns,current['ns'])
                maximum_ns=current['ns']if maximum_ns is None else max(maximum_ns,current['ns'])
                if previous_raw is not None and previous_raw[0]==current['source_segment']:
                    observe_interval(raw_intervals,current['ns']-previous_raw[1])
                previous_raw=(current['source_segment'],current['ns'])
            if current['invalid']:
                evaluation_anchor=None
            elif evaluation_anchor is None or evaluation_segment!=current['source_segment']:
                evaluation_anchor=current['ns'];evaluation_segment=current['source_segment'];evaluation_target=evaluation_anchor+100_000_000
            elif current['ns']>=evaluation_target:
                if current['ns']>=evaluation_target+100_000_000:
                    raise ValueError('Evaluation cannot pad unobserved source bins')
                write_line('evaluation-slots',{'t':str(evaluation_target),'i':current['index'],
                    'seg':current['source_segment'],'qs':scope(event),'a':str(current['ns'])})
                evaluation_count+=1;evaluation_target+=100_000_000
            legacy = {'source_clock':event['source_clock'],'frame_id':event['frame_id'],'epoch':event['epoch'],
                      'sample_index':event['sample_index'],'timestamp_ms':current['ns']/1e6 if current['ns']is not None else None,
                      'acceleration_unit':'g','gravity_included':True,'acceleration_g':event['acceleration_g']}
            for name, candidate in methods.items():
                if name=='original50':
                    value=candidate.accept(legacy)
                else:
                    packet=candidate.accept(event);value=packet['cue'];selected=packet.get('selection')
                    if packet['adapter_reset']:adapter_resets[name][packet['adapter_reset']]+=1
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
                write_line(name,result)
                totals[name][result['s']]+=1;reasons[name][result['r']]+=1
    finally:
        for handle in handles.values():
            handle.close()
    return {'raw_rows':raw_rows,'invalid_source_rows':invalid,
            'evaluation_slots':evaluation_count,'evaluation_slot_sha256':sha(folder/'evaluation-slots.jsonl'),
            'source_gap_count':raw_gap_count,'source_gap_delta_sum_ns':raw_gap_sum,
            'source_nonincreasing_intervals':raw_nonincreasing,
            'source_clock_span_ns':maximum_ns-minimum_ns if minimum_ns is not None else None,
            'adapter_reset_reasons':{name:dict(values)for name,values in adapter_resets.items()},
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


def score(path, segments, evaluation_path=None):
    counts = defaultdict(Counter)
    excluded = Counter()
    diagnostics = Counter()
    evaluation_reasons = Counter()
    targets = {}
    actual = {}
    legacy = []
    lag = Counter()
    with path.open() as source:
        for line in source:
            row = json.loads(line)
            if row['k'] == 'reset' or row['t'] is None:
                diagnostics['reset_or_unscheduled_cue'] += 1
                continue
            if row['k'] == 'completed_bin':
                full_key = paired_window_identity(row)
                if full_key is None:
                    diagnostics['pair_excluded_startup_window'] += 1
                elif full_key in targets:
                    raise ValueError('Duplicate actual full-window query')
                else:
                    targets[full_key] = row['s']
                key = (row['seg'], exact_ns(row['t']))
                if key in actual:
                    raise ValueError('Duplicate actual scheduled cue')
                actual[key] = row
            elif row['k'] == 'reference_query':
                legacy.append(row)
            else:
                raise ValueError('Unknown actual query kind')
            if row['a'] is not None:
                delay = exact_ns(row['a'])-exact_ns(row['t'])
                if delay < 0:
                    raise ValueError('Future target cannot be available')
                lag['count'] += 1; lag['sum_ns'] += delay
                lag['maximum_ns'] = max(lag['maximum_ns'], delay)
    actual_count = len(actual)
    matched_actual = set()
    if evaluation_path is None:
        queries = legacy
    else:
        if legacy:
            raise ValueError('Original phase reference cannot masquerade as time-bin evaluation')
        queries = []
        seen = set()
        with evaluation_path.open() as source:
            for line in source:
                slot = json.loads(line)
                target = exact_ns(slot['t']); available = exact_ns(slot['a'])
                raw_scope = decoded_scope(slot['qs'])
                key = (slot['seg'], target)
                if key in seen or available < target:
                    raise ValueError('Invalid duplicate/future evaluation slot')
                seen.add(key)
                cue = actual.get(key)
                state, reason = 'unknown', 'no_candidate_at_observed_source_slot'
                if cue is not None:
                    cue_scope = decoded_scope(cue['qs'])
                    if cue_scope[:3]+cue_scope[4:] != raw_scope[:3]+raw_scope[4:]:
                        reason = 'source_scope_mismatch'
                    elif cue['a'] is None or exact_ns(cue['a']) > available or cue['i'] > slot['i']:
                        reason = 'candidate_not_available_at_evaluation_slot'
                    else:
                        state, reason = cue['s'], 'actual_candidate_available'
                        matched_actual.add(key)
                # This is an evaluation UNKNOWN, never an invented measured-window cue.
                queries.append({'t':slot['t'],'i':slot['i'],'seg':slot['seg'],'s':state})
                evaluation_reasons[reason] += 1
    cursor = 0
    for row in queries:
        target = exact_ns(row['t'])
        while cursor < len(segments) and segments[cursor]['last'] < row['i']:
            cursor += 1
        segment = segments[cursor] if cursor < len(segments) else None
        if segment is None or not segment['first'] <= row['i'] <= segment['last'] or segment['label'] not in LABELS:
            excluded['unscorable_label'] += 1
        elif segment['seg'] != row['seg'] or not segment['start'] <= target <= segment['end']:
            excluded['source_or_label_boundary'] += 1
        elif target-segment['start'] < 1_000_000_000 or segment['end']-target < 1_000_000_000:
            excluded['one_second_boundary_guard'] += 1
        else:
            counts[str(segment['label'])][row['s']] += 1
    by_class = {str(key): {'name': LABELS[key], 'support': sum(counts[str(key)].values()),
                          **{state: counts[str(key)][state] for state in STATES}} for key in sorted(LABELS)}
    grouped = {name: Counter() for name in ['positive', 'negative']}
    for label, value in counts.items():
        grouped['positive' if int(label) in POSITIVE else 'negative'].update(value)
    return {'scheduled_queries': len(queries), 'actual_scheduled_cue_queries': actual_count,
            'actual_cues_not_used_at_evaluation_slot': len(set(actual)-matched_actual) if evaluation_path is not None else 0,
            'evaluation_unknown_or_available_reasons': dict(evaluation_reasons),
            'excluded': dict(excluded), 'diagnostics': dict(diagnostics), 'by_class': by_class,
            'grouped': {name: {'support': sum(value.values()), **{state: value[state] for state in STATES}}
                        for name, value in grouped.items()},
            'source_domain_actual_cue_availability': dict(lag)}, targets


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
                scores[method],targets[method]=score(run/subject/(method+'.jsonl'),segments,
                    None if method=='original50' else run/subject/'evaluation-slots.jsonl')
            paired=paired_summary(targets['timebin50'],targets['retained20'])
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
