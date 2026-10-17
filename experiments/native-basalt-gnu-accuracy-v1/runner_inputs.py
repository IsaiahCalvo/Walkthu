"""MIT. Sealed GNU RawVerified input binding; no reference/GT argument or read.

prepare(binding) returns private normalized-schema rows, seven-key scope and safe
hash/count proof metadata. binding is the root runner's raw_inputs subplan, with
schema walkthu-GNU-v2-accuracy-input-binding/v1 and exactly the twelve file refs
in REFS. Each ref is {path, realpath, bytes, sha256}, independently frozen by the
root execution plan after actual analysis/tool completion. This module verifies
existing producer facts; it does not authenticate an arbitrary caller's plan.
"""
import hashlib
import json
import math
import os
from pathlib import Path
import stat
from raw_adapter import RawAdapter, RAW_KEYS

M = 1024*1024
REFS = {'analysis_plan', 'analysis_execution_plan', 'analysis_worker', 'analysis_outer',
        'analysis_tool', 'summary', 'completion_seal', 'raw_verified', 'decisions',
        'calibration', 'config', 'declaration'}


def _need(ok, why):
    if not ok:
        raise ValueError(why)


def _integer(v, n):
    return type(v) is int and v == n


def _sha(v):
    _need(type(v) is str and len(v) == 64 and all(c in '0123456789abcdef' for c in v), 'pinned-sha256')
    return v


def _json(data):
    def pairs(items):
        d = {}
        for k, v in items:
            _need(k not in d, 'duplicate-json-key')
            d[k] = v
        return d
    def reject(_):
        raise ValueError('nonfinite-json-constant')
    value = json.loads(data.decode('utf-8'), object_pairs_hook=pairs, parse_constant=reject)
    _need(type(value) is dict, 'proof-object')
    return value


class _Files:
    def __init__(self):
        self.observed = {}

    def open(self, pin, cap):
        _need(type(pin) is dict and set(pin) == {'path', 'realpath', 'bytes', 'sha256'}, 'exact-file-pin')
        _need(type(pin['bytes']) is int and 0 < pin['bytes'] <= cap, 'bounded-file-pin')
        _sha(pin['sha256'])
        _need(type(pin['path']) is str and type(pin['realpath']) is str, 'explicit-pinned-path')
        p = Path(pin['path'])
        _need(p.is_absolute() and str(p) == str(p.resolve()) == pin['realpath'], 'canonical-no-alias-input')
        fd = os.open(p, os.O_RDONLY | os.O_NOFOLLOW)
        s = os.fstat(fd)
        if not stat.S_ISREG(s.st_mode) or s.st_size != pin['bytes']:
            os.close(fd)
            raise ValueError('pinned-regular-file-size')
        old = self.observed.get(str(p))
        identity = (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns)
        if old is not None and old != identity:
            os.close(fd)
            raise ValueError('input-file-identity-changed')
        self.observed[str(p)] = identity
        return os.fdopen(fd, 'rb')

    def read(self, pin, cap=8*M, retain=True):
        h = hashlib.sha256(); pieces = []; count = 0
        with self.open(pin, cap) as f:
            for b in iter(lambda: f.read(65536), b''):
                count += len(b)
                _need(count <= pin['bytes'], 'input-grew-during-read')
                h.update(b)
                if retain:
                    pieces.append(b)
        _need(count == pin['bytes'] and h.hexdigest() == pin['sha256'], 'pinned-file-body-hash')
        return b''.join(pieces) if retain else None

    def obj(self, pin):
        return _json(self.read(pin))

    def post(self):
        for path, identity in self.observed.items():
            s = os.lstat(path)
            _need(str(Path(path).resolve()) == path and stat.S_ISREG(s.st_mode) and
                  (s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns) == identity,
                  'input-file-post-identity')


def _owner(outer, worker_pin):
    _need(outer.get('job_passed') is True and outer.get('inner_receipt_verified') is True and
          _integer(outer.get('job_exit'), 0) and outer.get('job_cleanup', {}).get('remaining') == [] and
          outer.get('inner_receipt_sha256') == worker_pin['sha256'] and
          outer.get('inner_receipt') == worker_pin['path'], 'actual-owned-analysis-worker-required')


def _terminal(tool, outer_pin):
    _need(tool.get('schema') == 'walkthu-GNU-v2-analysis-tool-observation/v1' and
          _integer(tool.get('actual_tool_exit'), 0) and tool.get('outer_status') == 'passed' and
          tool.get('final_owned') == [] and _integer(tool.get('actual_inner_exit'), 0) and
          _integer(tool.get('publisher_exit'), 0), 'actual-analysis-tool-observation-required')
    wall = tool.get('actual_bash_wall_s')
    _need(type(wall) in (int, float) and math.isfinite(wall) and 0 < wall <= 180, 'actual-analysis-whole-wall')
    t = tool.get('outer_result', {})
    pub = t.get('publication', {})
    _need(t.get('status') == 'passed' and _integer(t.get('actual_inner_exit'), 0) and
          _integer(t.get('publisher_exit'), 0) and t.get('final_owned') == [] and
          t.get('job_cleanup', {}).get('remaining') == [] and
          t.get('publication_cleanup', {}).get('remaining') == [] and
          pub.get('receipt') == outer_pin['path'] and pub.get('sha256') == outer_pin['sha256'] and
          pub.get('job_passed') is True and pub.get('inner_receipt_verified') is True,
          'actual-analysis-owner-terminal-required')
    for phase in ('work', 'publication'):
        _need(t.get('phase_observations', {}).get(phase, {}).get('within_declared_phase') is True,
              'analysis-owner-phase-bound')


def _runtime_terminal(tool, outer_pin, outer, source_pins):
    """Join the external observation to this owner and independently pinned plan."""
    _need(tool.get('schema') == 'walkthu-GNU-v2-runtime-tool-observation/v1' and
          _integer(tool.get('actual_tool_exit'), 0) and tool.get('outer_status') == 'passed' and
          tool.get('final_owned') == [] and _integer(tool.get('actual_inner_exit'), 0) and
          _integer(tool.get('publisher_exit'), 0), 'actual-runtime-tool-observation')
    wall = tool.get('actual_bash_wall_s')
    _need(type(wall) in (int, float) and math.isfinite(wall) and 0 < wall <= 300,
          'actual-runtime-whole-wall')
    t = tool.get('outer_result', {})
    pub = t.get('publication', {})
    _need(t.get('status') == 'passed' and _integer(t.get('actual_inner_exit'), 0) and
          _integer(t.get('publisher_exit'), 0) and t.get('final_owned') == [] and
          t.get('job_cleanup', {}).get('remaining') == [] and
          t.get('publication_cleanup', {}).get('remaining') == [] and
          pub.get('receipt') == outer_pin['path'] and pub.get('sha256') == outer_pin['sha256'] and
          pub.get('job_passed') is True and pub.get('inner_receipt_verified') is True,
          'actual-runtime-owner-terminal-required')
    for phase in ('work', 'publication'):
        _need(t.get('phase_observations', {}).get(phase, {}).get('within_declared_phase') is True,
              'runtime-owner-phase-bound')
    plan_sha = _sha(tool.get('plan_sha256'))
    _need(outer.get('expected_plan_sha256') == plan_sha and type(source_pins) is dict,
          'runtime-observed-owned-plan-link')
    candidates = [dict(value, path=path) for path, value in source_pins.items()
                  if type(value) is dict and value.get('sha256') == plan_sha and
                  Path(path).name == 'plan.json']
    _need(len(candidates) == 1, 'independently-pinned-runtime-plan-required')
    return candidates[0]


def prepare(binding):
    """No partial rows escape; source-only implementation until real refs exist.

    The root runner must verify the actual imported source hashes and bind this
    subplan independently. GT remains unopened until this function returns.
    """
    _need(type(binding) is dict and set(binding) == REFS | {'schema'} and
          binding['schema'] == 'walkthu-GNU-v2-accuracy-input-binding/v1', 'exact-raw-input-binding-no-GT')
    f = _Files()
    docs = {k: f.obj(binding[k]) for k in ('analysis_plan', 'analysis_execution_plan', 'analysis_worker',
            'analysis_outer', 'analysis_tool', 'summary', 'completion_seal')}
    p, execution, w, outer, tool, summary, seal = (docs[k] for k in ('analysis_plan',
        'analysis_execution_plan', 'analysis_worker', 'analysis_outer', 'analysis_tool', 'summary', 'completion_seal'))
    _need(p.get('schema') == 'walkthu-GNU-v2-sealed-analysis-plan/v1' and _integer(p.get('frames'), 601) and
          p.get('GTRead') is False and p.get('estimatorExecution') is False and p.get('emitRawVerified') is True and
          p.get('prefixes') == [1, 8, 32, 128, 300], 'actual-fixed601-noGT-analysis-plan')
    _owner(outer, binding['analysis_worker']); _terminal(tool, binding['analysis_outer'])
    _need(outer.get('expected_plan_sha256') == binding['analysis_execution_plan']['sha256'], 'owned-analysis-plan-link')
    jobs = [j for j in execution.get('commands', []) if j.get('name') == 'analysis']
    _need(len(jobs) == 1 and jobs[0]['argv'][-3:-1] == [binding['analysis_plan']['path'], binding['analysis_plan']['sha256']],
          'executed-analysis-plan-argv-link')
    _need(w.get('schema') == 'walkthu-GNU-frontend-analysis-worker/v1' and w.get('status') == 'passed' and
          _integer(w.get('child_exit'), 0) and w.get('source_unchanged') is True and
          w.get('GT_or_estimator_execution') is False and _integer(w.get('frames'), 601) and
          _integer(w.get('prefixRecords'), 469), 'actual-complete-analysis-worker')
    _need(seal.get('schema') == 'walkthu-GNU-v2-601-qualification-completion-seal/v1' and
          seal.get('status') == 'all601-raw-witness-policy-and-retirement-verified' and
          _integer(seal.get('frames'), 601) and seal.get('analysisPlanSha256') == binding['analysis_plan']['sha256'] and
          seal.get('GTRead') is False and seal.get('estimatorExecution') is False and
          seal.get('nativeQualified') is False and seal.get('physicalAccuracy', 'MISSING') is None and
          seal.get('ownedWrapperAndActualToolExitStillRequired') is True, 'actual-qualification-completion-seal')
    for key in ('nativeFullRetirementVerified', 'protocolFooterVerified', 'protocolEOFVerified',
                'all601RawProofsVerified', 'sourceAndInputPostguardsVerified', 'rawVerifiedCanonicalFiveKeyRows'):
        _need(seal.get(key) is True, 'missing-actual-completion-fact:'+key)
    for key in ('frames', 'rawCurrentProofVerified', 'rawVerifiedRowsProduced'):
        _need(_integer(summary.get(key), 601), 'full601-analysis-summary')
    _need(summary.get('nativeFullRetirementVerified') is True and _integer(summary.get('prefixRecords'), 469) and
          summary.get('GTRead') is False and summary.get('estimatorExecution') is False and
          summary.get('sourceOrderedOfflineReplay') is True and summary.get('sourcePacedTimingQualified') is False,
          'completed-source-ordered-analysis-summary')
    evaluated, retired = summary.get('policyEvaluated'), summary.get('policyRetiredRows')
    _need(type(evaluated) is int and type(retired) is int and evaluated >= 0 and retired >= 0 and
          evaluated+retired == 601, 'all601-policy-denominator')
    for key, target in [('summarySha256', 'summary'), ('decisionsSha256', 'decisions'),
                        ('rawVerifiedSha256', 'raw_verified')]:
        _need(seal.get(key) == binding[target]['sha256'], 'sealed-output-hash-link')
    _need(w.get('summary_sha256') == binding['summary']['sha256'] and
          w.get('completion_seal_sha256') == binding['completion_seal']['sha256'] and
          w.get('raw_verified_sha256') == binding['raw_verified']['sha256'] and
          summary.get('rawVerifiedSha256') == binding['raw_verified']['sha256'] and
          summary.get('decisionSha256') == binding['decisions']['sha256'], 'actual-worker-output-links')
    for value in (seal.get('rawVerifiedRows'), w.get('raw_verified_rows')):
        _need(_integer(value, 601), 'sealed-raw601-count')
    for value in (seal.get('rawVerifiedBytes'), summary.get('rawVerifiedBytes'), w.get('raw_verified_bytes')):
        _need(type(value) is int and value == binding['raw_verified']['bytes'], 'sealed-raw-byte-count')
    # Reuse the producer's independently pinned real runtime and model evidence.
    runtime = f.obj(p['runtimeReceipt']); runtime_outer = f.obj(p['runtimeOuterReceipt'])
    runtime_tool = f.obj(p['runtimeToolObservation'])
    _need(runtime.get('status') == 'passed' and runtime.get('source_unchanged') is True and
          _integer(runtime.get('child_exit'), 0) and _integer(runtime.get('actual_consumer_exit'), 0) and
          _integer(runtime.get('frames'), 601) and runtime.get('input_preverified') is True and
          runtime.get('input_postverified') is True and type(runtime.get('actual_consumer_pid')) is int and
          runtime['actual_consumer_pid'] > 0, 'actual-successful601-native-runtime')
    _owner(runtime_outer, p['runtimeReceipt'])
    runtime_plan_pin = _runtime_terminal(runtime_tool, p['runtimeOuterReceipt'], runtime_outer, p.get('sourcePins'))
    f.read(runtime_plan_pin, 8*M, retain=False)
    _need(runtime.get('ELF', {}).get('sha256') == p['elf']['sha256'] and
          runtime.get('protocol', {}).get('sha256') == p['protocolLog']['sha256'] == seal.get('protocolSha256') and
          runtime.get('input_case_sha256') == p['case']['sha256'], 'actual-runtime-artifact-case-protocol')
    for key, cap in (('elf', 32*M), ('protocolLog', 128*M), ('case', 16*M)):
        f.read(p[key], cap, retain=False)
    config, declaration = f.read(binding['config'], 65536), f.read(binding['declaration'], 8192)
    calibration = f.read(binding['calibration'], 65536)
    declared = _json(declaration)
    _need(declared.get('config_sha256') == binding['config']['sha256'] and
          declared.get('calibration_sha256') == hashlib.sha256(calibration).hexdigest(), 'actual-sealed-model-hash-triplet')
    f.read(binding['decisions'], 8*M, retain=False)
    rows, adapter, count, h = [], None, 0, hashlib.sha256()
    with f.open(binding['raw_verified'], 128*M) as raw:
        while True:
            line = raw.readline(2*M+1)
            if not line:
                break
            _need(len(line) <= 2*M and line.endswith(b'\n') and len(line) > 1, 'bounded-complete-raw-jsonl-record')
            h.update(line); count += len(line)
            _need(count <= binding['raw_verified']['bytes'], 'raw-stream-exceeds-sealed-bytes')
            value = _json(line)
            _need(set(value) == RAW_KEYS and type(value.get('index')) is int and value['index'] == len(rows), 'canonical-five-key-raw-order')
            if adapter is None:
                c = value['nativeContext']
                _need(type(c) is dict and c.get('process_id') == runtime['actual_consumer_pid'] and
                      c.get('artifact_sha256') == p['elf']['sha256'], 'actual-runtime-current-native-context')
                adapter = RawAdapter(native_context=c, registration=value['registration'],
                                     declaration_utf8=declaration, config_utf8=config, queries=601)
            rows.append(adapter.adapt(value))
    _need(h.hexdigest() == binding['raw_verified']['sha256'] and count == binding['raw_verified']['bytes'], 'actual-raw-file-body-hash')
    _need(adapter is not None and len(rows) == 601, 'actual-complete601-raw-stream')
    adapter.finish()
    _need(summary.get('normalizedScope') == adapter.scope, 'actual-sealed-seven-key-model-scope')
    f.post()
    return {'rows': rows, 'scope': dict(adapter.scope), 'proof': {
        'schema': 'walkthu-GNU-v2-accuracy-input-proof/v1', 'rows': len(rows),
        'hashes': {k: binding[k]['sha256'] for k in sorted(REFS)},
        'runtimeELFSha256': p['elf']['sha256'], 'runtimeProtocolSha256': p['protocolLog']['sha256'],
        'runtimeCaseSha256': p['case']['sha256'],
        'configuredMaximumIndex': adapter.maximum_index, 'all601InputBindingVerified': True,
        'GTRead': False, 'estimatorExecution': False, 'newCandidateAuthority': False,
        'AndroidExecuted': False, 'physicalAccuracy': None}}
