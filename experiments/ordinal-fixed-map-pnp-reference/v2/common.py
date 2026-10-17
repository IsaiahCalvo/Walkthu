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
    output=Path(output);seal=json.loads((output/'input-seal.json').read_bytes())
    data=json.loads(pinned({**seal['inputs'],'path':str(output/'inputs.json')}))
    if data.get('schema')!='walkthu-sealed-authored-fixed-map-pnp-pairs/v1'or len(data['cases'])!=11:raise ValueError('exact11-case-cohort')
    seen=set()
    for c in data['cases']:
        if c['id']in seen or len(c['pairs'])!=60 or c['model']['width']!=640 or c['model']['height']!=480 or c['model']['K']!=[400,0,320,0,410,240,0,0,1]:raise ValueError('exact-same-K-and-pair-denominator')
        seen.add(c['id']);ids=set()
        for p in c['pairs']:
            if type(p['id'])is not int or p['id']in ids:raise ValueError('same-original-map-identity')
            ids.add(p['id'])
            if any(type(p[k])is not list or len(p[k])!=n for k,n in [('world',3),('image',2)])or any(type(x)not in(int,float)or not math.isfinite(x)for k in('world','image')for x in p[k]):raise ValueError('finite-same-world-image-pairs')
    return data,seal


def pnp_prerequisite(pin,expected=None):
    """No future proof exists yet. Exact admitted metadata must be frozen later, not invented here."""
    a=json.loads(pinned(pin))
    if a.get('schema')!='walkthu-fixed-map-pnp-reference-prerequisites/v1':raise ValueError('actual-PnP34-and-bootstrap-scene-proof-missing')
    if set(a.get('proofs',{}))!={'base42_SAMEA','bootstrapScene','PnP34'}or any(v is None for v in a['proofs'].values()):raise ValueError('future-proofNULL-cannot-admit')
    if expected is not None and (a['proofs']['base42_SAMEA']!=expected['base42Manifest'] or any(a['proofs'][k]!=expected['futureProofs'][k]for k in('bootstrapScene','PnP34'))):raise ValueError('exact-plan-owned-prerequisite-identity')
    base=prerequisite(a['proofs']['base42_SAMEA'])
    def join(proof,role,cap):
        meta=json.loads(pinned(proof))
        if meta.get('schema')!='walkthu-root-reviewed-ordinal-completed-proof/v1'or meta.get('role')!=role:raise ValueError('explicit-source-bound-role-proof')
        f=meta['files'];raw={k:pinned(v)for k,v in f.items()};w,o,t=(json.loads(raw[k])for k in('worker','owner','tool'))
        terminal=json.loads(t['stdout'])if'stdout'in t else t['outer_result']
        wall=t['monotonic_whole_s']if'monotonic_whole_s'in t else t['actual_bash_wall_s']
        if (t['actual_tool_exit']!=0 or not 0<=wall<cap or terminal['status']!='passed'or terminal['actual_inner_exit']!=0 or terminal['publisher_exit']!=0 or
            terminal['final_owned']or terminal['job_cleanup']['remaining']or terminal['publication_cleanup']['remaining']or
            any(terminal['phase_observations'].get(k,{}).get('within_declared_phase')is not True for k in('work','publication'))or
            terminal['publication']['job_passed']is not True or terminal['publication']['inner_receipt_verified']is not True or
            terminal['publication']['receipt']!=f['owner']['path']or terminal['publication']['sha256']!=f['owner']['sha256']or
            o['job_exit']!=0 or o['job_passed']is not True or o['inner_receipt_verified']is not True or o['job_cleanup']['remaining']or
            o['inner_receipt']!=f['worker']['path']or o['inner_receipt_sha256']!=f['worker']['sha256']or
            w['status']!='passed'or w['child_exit']!=0 or w['source_unchanged']is not True or
            o['expected_plan_sha256']!=f['runner_plan']['sha256']):raise ValueError('actual-owned-tool-receipt-phase-chain')
        for sample in o['resource_samples']:
            if sample['oom']or sample['oom_kill']or sample['tmp_free']<512*M or sample['source_free']<128*M or sample['forecast']>=15*1024**3:raise ValueError('actual-prerequisite-resource-proof')
        if not o['resource_samples']:raise ValueError('actual-observer-samples-missing')
        events=t['final3OOM']if'final3OOM'in t else t['OOM']
        if set(events)!={'oom','oom_kill','oom_group_kill'} or any(events.values()):raise ValueError('actual-final-OOM')
        if role=='bootstrap-scene-comparison-v2':
            if not t['actual_group_post_absence']or any(v is not True for v in t['actual_group_post_absence'].values())or not t['known_identity_post_absence']or any(v['original_identity_absent']is not True for v in t['known_identity_post_absence'].values()):raise ValueError('actual-scene-identity-absence')
            report=json.loads(raw['report'])
            if (f['runner_plan']['sha256']!='5a3e5ec312b5ad5b04a88d21bdf074a8cc47785c30dbe39d08fab055f5c447a4'or
                report['status']!='completed-diagnostics'or report['case_count']!=10 or report['input_pair_count']!=600 or
                report['portable_algorithm']!='ordinal-monocular-eight-point-policy/v2-thin-svd'or report['comparison_plan_sha256']!=f['runner_plan']['sha256']or
                any(report[k]!=0 for k in('required_positive_regressions','required_abstention_violations','required_reference_positive_unavailable','required_clean_analytic_regressions'))or
                w['actual_comparison_completed']is not True):raise ValueError('actual-independent-bootstrap-scenes-required')
            stages=w['stages']
            if len(stages)!=4 or any(v['name']!=name or v['cap_s']!=cap or v['actual_exit']!=0 or v['status']!='passed' or not 0<=v['wall_s']<=cap for v,(name,cap)in zip(stages,[('seal-inputs',10),('portable',35),('opencv',40),('score',15)])):raise ValueError('actual-bootstrap-four-stage-bounds')
            seals=w['input_and_method_seals'];basepath=str(Path(f['worker']['path']).parent)
            expected_names=['inputs.json','input-seal.json','portable-results.json','portable-seal.json','opencv-results.json','opencv-seal.json','comparison.json']
            if set(seals)!={basepath+'/'+n for n in expected_names}:raise ValueError('actual-bootstrap-all-seven-seals')
            inp=json.loads(raw['input_seal']);ps=json.loads(raw['portable_seal']);cs=json.loads(raw['opencv_seal'])
            if inp['comparisonPlanSha256']!=f['runner_plan']['sha256'] or inp['cases']!=10 or inp['pairs']!=600 or ps['truthFileOpened']is not False or cs['truthFileOpened']is not False or ps['input_sha256']!=inp['inputs']['sha256'] or cs['input_sha256']!=inp['inputs']['sha256']:raise ValueError('actual-bootstrap-input-before-method-seals')
            pairs=[('inputs.json',inp['inputs']['sha256']),('portable-results.json',ps['sha256']),('opencv-results.json',cs['sha256']),('input-seal.json',f['input_seal']['sha256']),('portable-seal.json',f['portable_seal']['sha256']),('opencv-seal.json',f['opencv_seal']['sha256']),('comparison.json',f['report']['sha256'])]
            if any(seals[basepath+'/'+n]!=digest for n,digest in pairs):raise ValueError('actual-bootstrap-method-body-seal-joins')
        else:
            if f['runner_plan']['sha256']!='910a04c9154e31a49e92eecd978b6b6dcd950262e6889fd6c6825927e0af372a' or f['algorithm_control_plan']['sha256']!='7198888dd313f407fdc89ace7b20232c67750ef2ea2af34f577b8b489220fdbc':raise ValueError('exact34-authored-control-source')
            tap=raw['TAP'].decode()
            for k,n in [('tests',34),('pass',34),('fail',0),('skipped',0),('cancelled',0),('todo',0)]:
                if re.findall(r'^# '+k+r' (\d+)$',tap,re.M)!=[str(n)]:raise ValueError('actual34-unskipped-TAP')
            names=['six-point DLT/full-cohort/refinement recovers actual analytic camera pose','one internal seed is consumed before the THIRD actual owned frame produces pose','thirty-two chronological analytic frames retain correct current fixed-map geometry','pure rotation is valid PnP with an existing genuine map, never bootstrap-only translation']
            if len(re.findall(r'^ok \d+ - ',tap,re.M))!=34 or any(not re.search(r'^ok \d+ - '+re.escape(n)+r'$',tap,re.M)for n in names):raise ValueError('actual-PnP-positive-math-controls')
            if w['schema']!='walkthu-ordinal-fixed-map-pnp-controls-worker/v2-rank-preflight' or w['numerical_PnP_controls_completed']is not True or w.get('remaining_direct_child')is not None or w['authored_tests']!=34 or w['actual_test_exit']!=0 or w['TAP_sha256']!=f['TAP']['sha256']or any(w[k]is not True for k in('source_pre_held','source_post_held')):raise ValueError('actual34-worker-source-joins')
            identity=json.loads(raw['live_identity'])
            if (t['schema']!='walkthu-PnP34-actual-tool-observation/v1' or identity['schema']!='walkthu-PnP34-caller-live-identities/v1' or
                t['plan_sha256']!=f['runner_plan']['sha256'] or t['live_owner_identity']!=f['live_identity'] or t['known_groups_remaining'] or
                t['proc_observed_self']is not True or t['tmp_free']<512*M or t['workspace_free']<128*M):raise ValueError('actual34-tool-scope-and-groups')
            identities=identity['identities'];post=t['known_live_identity_postcheck']
            expected_ids={(v['pid'],v['start'])for v in identities}
            if not identities or len(expected_ids)!=len(identities) or len(post)!=len(identities) or {(v['pid'],v['start'])for v in post}!=expected_ids or any(v['same_identity_present']is not False for v in post):raise ValueError('all-actual34-start-identities-absent')
            child=w['actual_child']
            if not any(all(v[k]==child[k]for k in('pid','start','group'))for v in identities):raise ValueError('actual34-Node-start-and-group')
            expected_counts={'tests':34,'pass':34,'fail':0,'cancelled':0,'skipped':0,'todo':0}
            if w['observed_TAP_counts']!=expected_counts or any(w['prerequisites'].get(k)is not True for k in('actual10scene600pairs_verified','actual42_verified','independent_SAMEA_verified','previous_failed27_preserved')):raise ValueError('actual34-complete-count-and-upstream-joins')
        return{'role':role,'actual_tool_whole_s':wall,'metadata_sha256':proof['sha256']}
    return{'base42_SAMEA':base,'bootstrapScene':join(a['proofs']['bootstrapScene'],'bootstrap-scene-comparison-v2',120),
           'PnP34':join(a['proofs']['PnP34'],'fixed-map-PnP34-controls',120),'current_plan_only_cannot_qualify':True}
