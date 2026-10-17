"""MIT. Bounded metadata/pair seals and actual prerequisite joins; no CV import."""
import hashlib
import json
import math
import os
from pathlib import Path
import re

M = 1024**2
CONTROL_PLAN_SHA = '4483fa638c4a426955048502ad4feaafaa6e934eadb366d755bc24902d8b1d90'
POSITIVES = ('nonplanar parallax recovers actual analytic camera motion up to a unit scale gauge',
             'bounded RANSAC retains genuine geometry while excluding mismatched correspondences')


def digest(path, check=lambda: None):
    h = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(M), b''):
            h.update(block); check()
    return h.hexdigest()


def pinned(pin, cap=2*M, check=lambda: None):
    p = Path(pin['path'])
    if not p.is_absolute() or str(p.resolve()) != str(p) or p.is_symlink() or pin['bytes'] > cap:
        raise ValueError('canonical-bounded-metadata-pin')
    data = p.read_bytes(); check()
    if len(data) != pin['bytes'] or hashlib.sha256(data).hexdigest() != pin['sha256']:
        raise ValueError('exact-metadata-byte-pin')
    return data


def write(path, value):
    data = (json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False)+'\n').encode()
    if len(data) > 2*M: raise ValueError('bounded-artifact')
    with Path(path).open('xb') as stream:
        stream.write(data); stream.flush(); os.fsync(stream.fileno())
    return {'path': str(path), 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()}


def prerequisite(pin):
    """Join actual42+independent SAMEA receipts; root tool capture is the trust boundary."""
    a = json.loads(pinned(pin))
    if a.get('schema') != 'walkthu-scene-v2-source-bound-prerequisites/v1' or a.get('status') != 'actual-proofs-bound-external-root-lease-required':
        raise ValueError('actual-positive-prerequisite-still-missing')
    files = a['files']
    expected = {'worker','TAP','owner','tool','control_plan','live_identity',
                'sameA_worker','sameA_owner','sameA_tool','sameA_metrics','sameA_plan'}
    if set(files) != expected: raise ValueError('complete-prerequisite-chain')
    bodies = {k:pinned(v) for k,v in files.items()}
    if hashlib.sha256(bodies['control_plan']).hexdigest() != CONTROL_PLAN_SHA:
        raise ValueError('actual42-exact-control-plan')
    w,o,t,live = (json.loads(bodies[k]) for k in ('worker','owner','tool','live_identity'))
    if (w['schema'] != 'walkthu-ordinal-monocular-controls-worker/v1' or w['status'] != 'passed' or
        w['child_exit'] != 0 or w['actual_test_exit'] != 0 or w['authored_tests'] != 42 or
        any(w.get(k) is not True for k in ('source_unchanged','source_pre_held','source_post_held','numerical_initializer_controls_completed')) or
        w.get('remaining_direct_child') is not None or w['TAP_sha256'] != files['TAP']['sha256']):
        raise ValueError('actual42-worker-source-TAP-completion')
    tap=bodies['TAP'].decode()
    for key,n in [('tests',42),('pass',42),('fail',0),('skipped',0),('cancelled',0),('todo',0)]:
        if re.findall(r'^# '+key+r' (\d+)$',tap,re.M) != [str(n)] or w['observed_TAP_counts'][key] != n:
            raise ValueError('exact42-unskipped-TAP')
    if len(re.findall(r'^ok \d+ - ',tap,re.M)) != 42 or any(not re.search(r'^ok \d+ - '+re.escape(name)+r'$',tap,re.M) for name in POSITIVES):
        raise ValueError('actual-two-named-positive-controls')
    def complete(owner,terminal,worker_key,owner_key,plan_sha):
        if (owner['job_passed'] is not True or owner['job_exit'] != 0 or owner['inner_receipt_verified'] is not True or
            owner['expected_plan_sha256'] != plan_sha or owner['inner_receipt'] != files[worker_key]['path'] or
            owner['inner_receipt_sha256'] != files[worker_key]['sha256'] or owner['job_cleanup']['remaining'] or
            terminal['status'] != 'passed' or terminal['actual_inner_exit'] != 0 or terminal['publisher_exit'] != 0 or
            terminal['final_owned'] or terminal['job_cleanup']['remaining'] or terminal['publication_cleanup']['remaining'] or
            terminal['publication']['receipt'] != files[owner_key]['path'] or terminal['publication']['sha256'] != files[owner_key]['sha256'] or
            terminal['publication']['job_passed'] is not True or terminal['publication']['inner_receipt_verified'] is not True or
            any(terminal['phase_observations'].get(k,{}).get('within_declared_phase') is not True for k in ('work','publication'))):
            raise ValueError('actual-tool-owned-completion-chain')
        samples=owner['resource_samples']
        if not samples or any(s['oom'] or s['oom_kill'] or s['tmp_free']<512*M or s['source_free']<128*M or s['forecast']>=15*1024**3 for s in samples):
            raise ValueError('actual-resource-proof')
    if (t['schema'] != 'walkthu-ordinal-controls-actual-tool-observation/v1' or t['actual_tool_exit'] != 0 or
        not 0 <= t['actual_bash_wall_s'] < 60 or any(t['OOM'].values()) or t['tmp_free']<512*M or t['workspace_free']<128*M or
        t['live_owner_identity'] != files['live_identity'] or live['schema'] != 'walkthu-ordinal-live-owner-identity/v1'):
        raise ValueError('actual42-tool-and-live-identity')
    actual=live['actual_node']
    if any(w['actual_child'][k] != actual[k] for k in ('pid','start','group')): raise ValueError('exact-live-Node-startticks')
    live_ids={str(actual['pid'])}|{str(r['pid'])for r in live['actual_group_and_parent_rows']}
    if set(t['known_live_identity_post_absence']) != live_ids or any(v is not True for v in t['known_live_identity_post_absence'].values()):
        raise ValueError('actual42-all-known-owned-identities-absent')
    complete(o,t['outer_result'],'worker','owner',CONTROL_PLAN_SHA)
    sw,so,st,sm = (json.loads(bodies[k]) for k in ('sameA_worker','sameA_owner','sameA_tool','sameA_metrics'))
    same_plan=hashlib.sha256(bodies['sameA_plan']).hexdigest()
    if same_plan != 'ff509030ecd0e29e4cf6319a8e849334330517076d4dbddcc70d695731b008c1':raise ValueError('exact-independent-SAMEA-plan')
    matrix='fc37bf47018769029d97f7383a4f32f92d4e4bdb41b62ff8d63992baeb8dce7d'
    if (sw['status'] != 'passed' or sw['child_exit'] != 0 or sw['matrix_sha256'] != matrix or
        any(sw.get(k) is not True for k in ('source_unchanged','source_pre_held','source_post_held')) or
        st['schema'] != 'walkthu-same-A-SVD-external-tool-observation/v1' or st['actual_tool_exit'] != 0 or
        not 0 <= st['monotonic_whole_s'] < 45 or st['outer_group_absent'] is not True or
        sm['status'] != 'completed-diagnostic-not-algorithm-pass' or sm['matrix_sha256'] != matrix or
        sm['active_checks_under_original_gate'] is not True or sm['old_fullU_gate_failure_not_erased'] is not True or
        sm['original_arithmetic_gate'] != 1e-4 or sm['threshold_changed'] is not False or sm['initializer_controls_rerun'] is not False):
        raise ValueError('independent-SAMEA-active-factors-and-preserved-failure')
    complete(so,json.loads(st['stdout']),'sameA_worker','sameA_owner',same_plan)
    return {'actual42_controls_verified':True,'independent_SAMEA_verified':True,'admission_sha256':pin['sha256'],
            'control_plan_sha256':CONTROL_PLAN_SHA,'trusted_boundary':'agent-captured-actual-tool-events-independently-root-reviewed',
            'positive_control_names':list(POSITIVES),'old37_failed_binding_preserved':True}


def inputs(output):
    output = Path(output); seal = json.loads((output/'input-seal.json').read_bytes())
    p = seal['inputs']; p = {**p, 'path': str(output/'inputs.json')}
    document = json.loads(pinned(p))
    if document.get('schema') != 'walkthu-sealed-ordinal-pairs/v1' or len(document['cases']) != 10:
        raise ValueError('exact-ten-case-pair-seal')
    seen = set()
    for c in document['cases']:
        if c['id'] in seen or len(c['pairs']) != 60 or len(c['model']['K']) != 9:
            raise ValueError('fixed-case-and-pair-denominator')
        if (c['model']['width'] != 640 or c['model']['height'] != 480 or
                c['model']['K'] != [400,0,320,0,410,240,0,0,1]):
            raise ValueError('same-exact-fixture-K-and-raster')
        seen.add(c['id']); ids = set()
        for p in c['pairs']:
            if type(p['id']) is not int or p['id'] in ids:
                raise ValueError('exact-feature-identity')
            ids.add(p['id'])
            if (any(type(p[k]) is not list or len(p[k]) != 2 for k in ('a','b')) or
                    any(type(v) not in (int,float) or not math.isfinite(v) for key in ('a','b') for v in p[key])):
                raise ValueError('finite-owned-source-pairs')
    return document, seal
