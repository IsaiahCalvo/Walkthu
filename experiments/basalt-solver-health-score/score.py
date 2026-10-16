"""MIT. Raw solver diagnostic only; never a provider candidate or recovery gate."""
import collections
import importlib.util
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('frozen_solver_rigid_math', HERE / 'fixed_rigid_math.py')
rigid = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rigid)
MAX_DAMPING = 'Solver did not converge and reached maximum damping lambda'
ARTIFACT = '659bc07edfef93fc786cd1c6314c1374b0053ae24c8fc8f88aaf70b23b63e701'
CATEGORIES = ('not-attempted', 'converged', 'max-damping', 'budget-exhausted', 'other-terminated', 'other-unconverged', 'solver-unavailable')

def need(value, reason):
    if not value:
        raise ValueError(reason)

def exact_count(value, maximum=2**53-1):
    need(type(value) is int and 0 <= value <= maximum, 'exact bounded count')
    return value

def classify(packet):
    begin, finish = packet.get('optimizer_begin'), packet.get('optimizer_finish')
    if begin is None:
        return 'solver-unavailable'
    need(type(begin) is dict and type(begin.get('attempted')) is bool, 'actual attempted flag')
    if not begin['attempted']:
        need(finish is None, 'warmup finish contradiction')
        return 'not-attempted'
    if finish is None:
        return 'solver-unavailable'
    need(type(finish) is dict and type(finish.get('converged')) is bool and type(finish.get('terminated')) is bool, 'actual finish flags')
    n, rejected = exact_count(finish['iterations'], 128), exact_count(finish['rejected_iterations'], 128)
    need(rejected <= n and finish['reason_truncated'] is False and type(finish['source_reason']) is str and len(finish['source_reason'].encode()) == exact_count(finish['reason_bytes'], 512), 'actual finish reason/count')
    if finish['converged']:
        need(finish['terminated'] and n > rejected, 'convergence requires accepted step/termination')
        return 'converged'
    if finish['source_reason'] == MAX_DAMPING:
        need(finish['terminated'], 'maximum damping termination')
        return 'max-damping'
    if not finish['terminated'] and n == 16:
        return 'budget-exhausted'
    return 'other-terminated' if finish['terminated'] else 'other-unconverged'

def load_rows(path, check=lambda: None):
    path = Path(path)
    need(path.is_file() and not path.is_symlink() and path.stat().st_size <= 64*1024*1024, 'bounded regular601 stream')
    rows = []
    with path.open() as stream:
        for line in stream:
            check()
            need(len(line.encode()) <= 1024*1024 and len(rows) < 601, 'bounded601 record')
            rows.append(json.loads(line, parse_constant=lambda _: (_ for _ in ()).throw(ValueError('nonfinite JSON'))))
    need(len(rows) == 601, 'all601 rows required')
    return rows

def parse_rows(rows, profile, rule, pins, check=lambda: None):
    need(len(rows) == 601, 'all601 denominator')
    result = []; previous_target = previous_consumed = previous_emission = None; observer_owner = None; phase = 'waiting'
    last_imu = -1; last_ordinal = -1
    expected_scope = ('TUMVI-author-common-nanoseconds', 'room1-author-export-1', 'basalt-frontend-comparison-world-'+profile)
    for index, row in enumerate(rows):
        check(); raw = row['input']; target = rigid.ns(raw['source_ns'])
        need(type(raw['source_camera_index']) is int and raw['source_camera_index'] == index and (previous_target is None or target > previous_target), 'exact source index/clock')
        available = rigid.ns(raw['available_source_ns']); need(available > target, 'actual first later source available')
        need(type(raw['imu']) is list and 1 <= len(raw['imu']) <= 32, 'bounded actual raw IMU')
        for sample in raw['imu']:
            stamp = rigid.ns(sample['source_ns']); ordinal = exact_count(sample['source_csv_ordinal'])
            need(stamp > last_imu and ordinal == last_ordinal+1 and sample['accel_unit'] == 'm/s2' and sample['gyro_unit'] == 'rad/s' and sample['source_vector_frame'] == 'TUMVI-author-corrected-IMU-coordinate-frame', 'actual IMU clock/ordinal/units/frame')
            rigid.vector(sample['accel'], 3); rigid.vector(sample['gyro'], 3); last_imu, last_ordinal = stamp, ordinal
        need(last_imu == available, 'actual ingested source watermark')
        provider = row['provider']; state = provider['state']; candidate = provider['candidate']
        need(state in ('waiting','conditional','lost') and provider['nativeQualified'] is False and provider['physicalAccuracy'] is None and (candidate is not None) == (state == 'conditional'), 'strict provider states remain separate')
        need(not (phase == 'lost' and state != 'lost' or phase == 'conditional' and state == 'waiting'), 'sticky original provider loss')
        if state != 'waiting': phase = state
        d = row.get('output')
        record = {'index': index, 't_ns': target, 'provider_state': state, 'provider_reason': provider['reason'], 'solver_category': 'solver-unavailable', 'pose': None}
        if d is not None:
            need(type(d) is dict and d['native_qualified_position'] is False and type(d['revision']) is int and d['revision'] == 0 and d['target_ns'] == raw['source_ns'] and d['capture_id'] == 'room1-cam0-'+str(index), 'actual source target/capture/revision')
            need(tuple(d[k] for k in ('source_clock','clock_epoch','frame_epoch')) == expected_scope and d['frame'] == 'Basalt-local-world-from-IMU-body-T_world_imu' and d['units'] == 'm', 'one exact clock/frame/IMU pose domain')
            consumed, emission, receipt = (rigid.ns(d[k]) for k in ('consumed_imu_ns','emission_steady_ns','receipt_steady_ns'))
            need(target <= consumed <= target+10_000_000 and consumed <= available and receipt >= emission and rigid.ns(d['maximum_consumed_imu_gap_ns']) <= 20_000_000 and (previous_consumed is None or consumed > previous_consumed) and (previous_emission is None or emission >= previous_emission), 'actual consumed/emission source clock')
            previous_consumed, previous_emission = consumed, emission
            packet = d['source_support_observer']
            need(type(packet) is dict and type(packet['abi_version']) is int and packet['abi_version'] == 1 and packet['metadata_complete'] is True and packet['available'] is True and packet['native_qualified_position'] is False and packet['invalid_event'] is False, 'actual complete diagnostic observer')
            for key in ('source_emission_revision','duplicate_events','dropped_events','linearization_order_failures','callback_faults_before_emit','invalid_raw_clock_events','dropped_frames'):
                need(type(packet[key]) is int and packet[key] == 0, 'observer integrity counters')
            for key in ('source_clock','clock_epoch','frame_epoch'):
                need(packet[key] == d[key], 'observer source domain')
            need(packet['target_ns'] == d['target_ns'] and packet['consumed_raw_imu_ns'] == d['consumed_imu_ns'] and packet['maximum_consumed_raw_gap_ns'] == d['maximum_consumed_imu_gap_ns'], 'observer actual source watermark')
            observed_emission = rigid.ns(packet['emission_steady_ns']); need(emission <= observed_emission <= receipt and packet['unavailable_clock_fields'] == [], 'observer clocks available')
            handle = exact_count(packet['reactor_handle'], 2**31-1); epoch = packet['local_instance_epoch']
            need(handle > 0 and type(epoch) is str and epoch.isascii() and epoch.isdecimal() and str(int(epoch)) == epoch and 0 < int(epoch) <= 2**64-1, 'observer instance identity')
            owner = (handle, epoch); need(observer_owner is None or observer_owner == owner, 'mixed raw solver instance'); observer_owner = owner
            record['solver_category'] = classify(packet)
            need(type(d['finite']) is bool, 'known raw finite flag')
            if d['finite']:
                record['pose'] = {'position': rigid.vector(d['position'],3), 'quaternion': rigid.quaternion(d['quaternion_wxyz'])}
            else:
                need(d['position'] is None and d['quaternion_wxyz'] is None, 'unknown pose is not filled')
            if candidate is not None:
                need(candidate['artifactSha256'] == ARTIFACT and candidate['lineagePolicy'] == 'rolling-four-mature-sets-v1' and candidate['qualification'] == 'conditional' and candidate['nativeQualified'] is False, 'actual eligible anchor declaration')
                expected = {'targetNs': d['target_ns'], 'consumedImuNs':d['consumed_imu_ns'],'emissionSteadyNs':d['emission_steady_ns'],'receiptSteadyNs':d['receipt_steady_ns'],'captureId':d['capture_id'], 'sourceClock':expected_scope[0],'clockEpoch':expected_scope[1],'frameEpoch':expected_scope[2], 'worldEpoch':'basalt-frontend-first-origin-'+profile,'reactorHandle':handle,'observerInstanceEpoch':epoch, 'profileId':'provided-room1-'+profile+'-native-floor-nearest-center-full512square-div256','profileRestartKey':'provided-calib:'+pins['provided-calibration.json']['sha256']+':config:'+pins['provided-config.json']['sha256']}
                need(all(candidate[k] == v for k,v in expected.items()), 'candidate exact raw emission/profile')
                need([candidate[k] for k in ('xM','yM','upM')] == d['position'] and candidate['quaternionWxyz'] == d['quaternion_wxyz'], 'candidate equals actual raw pose')
                need(all(candidate[k] is None for k in ('physicalUp','reportedErrorM','walkingHeading','physicalFloor','geometricInlierVerification','visualObservability','sameWorldRecoveryQualified')), 'no physical qualification')
        else:
            need(candidate is None, 'no candidate without raw emission')
        result.append(record); previous_target = target
    states = dict(collections.Counter(r['provider_state'] for r in result)); categories = dict(collections.Counter(r['solver_category'] for r in result))
    need(states == rule['expected_provider_states'] and categories == rule['expected_solver_categories'], 'all601 sealed category counts')
    eligible = [r['index'] for r in result if r['provider_state'] == 'conditional']; lost = [r['index'] for r in result if r['provider_state'] == 'lost']
    need(eligible and eligible[0] == rule['anchor_index'] and lost and lost[0] == rule['expected_first_loss_index'], 'fixed sealed first eligible/loss indices')
    return result

def assess(records, truth, anchor):
    need([r['index'] for r in records] == list(range(len(records))) and 0 <= anchor < len(records), 'fixed complete assessment denominator')
    times = [r['t_ns'] for r in truth]
    need(all(b > a for a,b in zip(times,times[1:])), 'ordered reference')
    first = rigid.reference_at(truth, times, records[anchor]['t_ns']); pose = records[anchor]['pose']
    alignment = None
    if first is not None and pose is not None:
        q = rigid.multiply(first[0]['quaternion'], rigid.conjugate(pose['quaternion']))
        offset = tuple(a-b for a,b in zip(first[0]['position'],rigid.rotate(q,pose['position'])))
        alignment = q, offset
    details = []; previous = None
    for row in records[anchor:]:
        detail = {k:row[k] for k in ('index','t_ns','provider_state','provider_reason','solver_category')}
        actual = rigid.reference_at(truth,times,row['t_ns'])
        detail['raw_pose_available'] = row['pose'] is not None; detail['reference_available'] = actual is not None
        detail['error_m'] = detail['raw_step_m'] = detail['reference_step_m'] = detail['step_error_m'] = None
        if alignment is not None and row['pose'] is not None and actual is not None:
            aligned = tuple(a+b for a,b in zip(rigid.rotate(alignment[0],row['pose']['position']),alignment[1])); reference = actual[0]['position']
            detail['error_m'] = rigid.norm(tuple(a-b for a,b in zip(aligned,reference)))
            if previous is not None and previous[0]+1 == row['index']:
                ep = tuple(a-b for a,b in zip(aligned,previous[1])); gp = tuple(a-b for a,b in zip(reference,previous[2]))
                detail['raw_step_m'],detail['reference_step_m'],detail['step_error_m'] = rigid.norm(ep),rigid.norm(gp),rigid.norm(tuple(a-b for a,b in zip(ep,gp)))
            previous = row['index'],aligned,reference
        else: previous = None
        details.append(detail)
    def summary(rows):
        return {'queries':len(rows),'raw_pose_available':sum(r['raw_pose_available'] for r in rows),'reference_available':sum(r['reference_available'] for r in rows),'scored':sum(r['error_m'] is not None for r in rows),'unknown':sum(r['error_m'] is None for r in rows),
            'error_m_including_anchor':rigid.statistics([r['error_m'] for r in rows if r['error_m'] is not None]),'error_m_excluding_forced_anchor':rigid.statistics([r['error_m'] for r in rows if r['error_m'] is not None and r['index'] != anchor]),
            **{key:rigid.statistics([r[key] for r in rows if r[key] is not None]) for key in ('raw_step_m','reference_step_m','step_error_m')}}
    losses = [r for r in details if r['provider_state'] == 'lost']; first_lost = losses[0] if losses else None; last = details[-1]
    aggregate = {'all_query_count':len(records),'pre_anchor_queries':anchor,'pre_anchor_provider_states':dict(collections.Counter(r['provider_state'] for r in records[:anchor])),'pre_anchor_solver_categories':dict(collections.Counter(r['solver_category'] for r in records[:anchor])),'all601_raw_pose_available':sum(r['pose'] is not None for r in records),'all601_reference_available':sum(rigid.reference_at(truth,times,r['t_ns']) is not None for r in records),'all601_provider_states':dict(collections.Counter(r['provider_state'] for r in records)),'all601_solver_categories':dict(collections.Counter(r['solver_category'] for r in records)),
        'fixed_suffix':{'first':anchor,'last':len(records)-1,'queries':len(records)-anchor},'fixed_anchor_available':alignment is not None,'fixed_scale':1,
        'overall':summary(details),'by_solver':{category:summary([r for r in details if r['solver_category']==category]) for category in CATEGORIES},
        'by_strict_provider':{state:summary([r for r in details if r['provider_state']==state]) for state in ('waiting','conditional','lost')},
        'strict_lost_by_solver':{category:summary([r for r in losses if r['solver_category']==category]) for category in CATEGORIES},
        'loss_boundary':{'first_lost_index':first_lost['index'] if first_lost else None,'first_lost_error_m':first_lost['error_m'] if first_lost else None,'first_lost_step_m':first_lost['raw_step_m'] if first_lost else None,'final_index':last['index'],'final_error_m':last['error_m'],'error_norm_change_after_loss_m':last['error_m']-first_lost['error_m'] if first_lost and first_lost['error_m'] is not None and last['error_m'] is not None else None},
        'raw_poses_are_eligible_provider_positions':False,'post_loss_candidate_revival':False,'alignment':'one fixed anchor reference position+orientation and raw IMU pose; scale1; no later fit','physical_recovery_qualification':None,'native_phone_accuracy':None,'single_fix_reference_orientation_available':False}
    return aggregate, details
