"""MIT. Bounded metadata/pair seals and actual prerequisite joins; no CV import."""
import hashlib
import json
import math
import os
from pathlib import Path
import re

M = 1024**2
CONTROL_PLAN_SHA = '2d4ac472b3051364dfb7231b57c50358ffb0888fb8a9189e29f9890265f90689'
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
    """The admitted TOOL observation is a trusted root fact, not worker self-proof."""
    a = json.loads(pinned(pin))
    if a.get('schema') != 'walkthu-root-admitted-ordinal37-controls/v1' or a.get('status') != 'root-admitted-actual37-controls':
        raise ValueError('actual-positive-prerequisite-still-missing')
    files = a['files']
    if set(files) != {'worker', 'TAP', 'owner', 'tool', 'control_plan'}:
        raise ValueError('complete-prerequisite-chain')
    bodies = {k: pinned(v) for k, v in files.items()}
    if hashlib.sha256(bodies['control_plan']).hexdigest() != CONTROL_PLAN_SHA:
        raise ValueError('original37-source-control-plan')
    w, o, t = (json.loads(bodies[k]) for k in ('worker', 'owner', 'tool'))
    if (w['schema'] != 'walkthu-ordinal-monocular-controls-worker/v1' or w['status'] != 'passed' or
            w['child_exit'] != 0 or w['actual_test_exit'] != 0 or w['authored_tests'] != 37 or
            any(w.get(k) is not True for k in ('source_unchanged','source_pre_held','source_post_held',
                                              'numerical_initializer_controls_completed')) or
            w.get('remaining_direct_child') is not None or w['TAP_sha256'] != files['TAP']['sha256']):
        raise ValueError('actual37-worker-source-TAP-completion')
    tap = bodies['TAP'].decode()
    for key, expected in [('tests',37),('pass',37),('fail',0),('skipped',0),('cancelled',0),('todo',0)]:
        if re.findall(r'^# '+key+r' (\d+)$', tap, re.M) != [str(expected)]:
            raise ValueError('exact37-unskipped-TAP')
    if len(re.findall(r'^ok \d+ - ', tap, re.M)) != 37 or any(
            not re.search(r'^ok \d+ - '+re.escape(name)+r'$', tap, re.M) for name in POSITIVES):
        raise ValueError('actual-two-named-positive-controls')
    terminal = t['terminal']
    if (o['job_passed'] is not True or o['job_exit'] != 0 or o['inner_receipt_verified'] is not True or
            o['expected_plan_sha256'] != CONTROL_PLAN_SHA or o['inner_receipt'] != files['worker']['path'] or
            o['inner_receipt_sha256'] != files['worker']['sha256'] or o['job_cleanup']['remaining'] or
            t['actual_tool_exit'] != 0 or not 0 <= t['actual_observed_whole_s'] < 60 or
            terminal['status'] != 'passed' or terminal['actual_inner_exit'] != 0 or terminal['publisher_exit'] != 0 or
            terminal['final_owned'] or terminal['job_cleanup']['remaining'] or terminal['publication_cleanup']['remaining'] or
            terminal['publication']['receipt'] != files['owner']['path'] or
            terminal['publication']['sha256'] != files['owner']['sha256'] or
            terminal['publication']['job_passed'] is not True or terminal['publication']['inner_receipt_verified'] is not True or
            any(terminal['phase_observations'].get(k, {}).get('within_declared_phase') is not True for k in ('work','publication'))):
        raise ValueError('independent-root-tool-owned-completion-chain')
    samples = o['resource_samples']
    if not samples or any(s['oom'] or s['oom_kill'] or s['tmp_free'] < 512*M or
            s['source_free'] < 128*M or s['forecast'] >= 15*1024**3 for s in samples):
        raise ValueError('actual-controls-resource-proof')
    return {'actual37_controls_verified': True, 'admission_sha256': pin['sha256'],
            'control_plan_sha256': CONTROL_PLAN_SHA, 'trusted_boundary': 'root-observed-tool-event',
            'positive_control_names': list(POSITIVES)}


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
