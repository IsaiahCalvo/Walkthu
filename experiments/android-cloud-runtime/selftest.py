"""Actual UIAutomator self-test collector. Fixtures exercise parsing, never Android success.

Host observations only: app-native ACK != Worker completion != physical tracking.
No screen coordinates are guessed; taps are scoped to one unambiguous app-owned node.
"""
import json
import re
import time
import xml.etree.ElementTree as ET
from authored_flow import PREFIX as AUTHORED_FLOW_PREFIX, parse as authored_flow_status, Evidence as AuthoredFlowEvidence

from generic_flow import PREFIX as GENERIC_FLOW_PREFIX, parse as generic_flow_status, Evidence as GenericFlowEvidence

MAX_XML = 1024 * 1024
MAX_COUNT = 9007199254740991
WORKER_PREFIX = 'WALKTHU_WORKER_STATUS '
PROTOCOL = 'walkthu-cloud-worker-status/v2'
LEGACY_PROTOCOL = 'walkthu-cloud-worker-status/v1'
AUTHORED_PREFIX = 'WALKTHU_AUTHORED_WORKER_V1 '
ORIGINAL_FLOW_PREFIX = 'WALKTHU_ORIGINAL_FLOW_STATUS '
CAPTURE = re.compile(r'^Frames accepted (0|[1-9][0-9]*) · ACK successes \(all channels\) (0|[1-9][0-9]*) · failures (0|[1-9][0-9]*)$')
CHANNELS = re.compile(r'^Frame ACK successes (0|[1-9][0-9]*) · IMU ACK successes (0|[1-9][0-9]*) · failures (0|[1-9][0-9]*)$')
SOURCE_PHASE = re.compile(r'^(idle|permission|starting|capturing|unsupported|denied|failed) · [0-9]+ features · [0-9]+ IMU samples received$')
BOUNDS = re.compile(r'^\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]$')


def count(value):
    if type(value) is not int or not 0 <= value < MAX_COUNT:
        raise ValueError('Malformed or saturated primitive counter')
    return value


def worker_status(text):
    if not text.startswith(WORKER_PREFIX):
        return None
    if len(text) > 8192:
        raise ValueError('Worker marker exceeds primitive bound')
    def unique(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('Duplicate Worker field')
            result[key] = value
        return result
    value = json.loads(text[len(WORKER_PREFIX):], object_pairs_hook=unique)
    required = {'protocol', 'phase', 'reason', 'generation', 'completedFrames',
                'startupFramesNotAdmitted', 'startupImuRecordsUnknown', 'nativeQualified', 'metricPose',
                'kernelReadyObserved', 'lastConsumedDerivedGridRecords', 'imuAbiCommandCount',
                'captureGeneration', 'transportAckSuccesses', 'transportAckFailures', 'transportAckScope'}
    if type(value) is dict and value.get('protocol') == PROTOCOL:
        required |= {'frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'}
    if type(value) is not dict or set(value) != required or value['protocol'] not in (PROTOCOL, LEGACY_PROTOCOL):
        raise ValueError('Unexpected Worker marker schema')
    if value['phase'] not in ('idle', 'waiting-host', 'waiting-model', 'initializing', 'ready',
                              'failed', 'retired', 'unavailable', 'unknown'):
        raise ValueError('Unexpected Worker phase')
    if type(value['reason']) is not str or len(value['reason']) > 256:
        raise ValueError('Unexpected Worker reason')
    for key in ('generation', 'completedFrames', 'startupFramesNotAdmitted', 'startupImuRecordsUnknown',
                'lastConsumedDerivedGridRecords', 'captureGeneration', 'transportAckSuccesses', 'transportAckFailures'):
        if value[key] is not None:
            count(value[key])
    if value['protocol'] == PROTOCOL:
        for key in ('frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'):
            if value[key] is not None:
                count(value[key])
        channels = [value[key] for key in ('frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses')]
        if value['transportAckSuccesses'] is not None and sum(v for v in channels if v is not None) > value['transportAckSuccesses']:
            raise ValueError('Channel ACK successes exceed reported total')
    if value['lastConsumedDerivedGridRecords'] is not None and value['lastConsumedDerivedGridRecords'] > 64:
        raise ValueError('Derived-grid diagnostic exceeds source bound')
    if type(value['kernelReadyObserved']) is not bool or value['imuAbiCommandCount'] is not None or value['transportAckScope'] != 'controller-instance-lifetime-all-channels':
        raise ValueError('Worker readiness/ACK/IMU scope mismatch')
    if value['nativeQualified'] is not False or value['metricPose'] is not None:
        raise ValueError('Self-test must not claim physical pose authority')
    return value


def authored_status(text):
    if not text.startswith(AUTHORED_PREFIX):
        return None
    if len(text) > 4096:
        raise ValueError('Authored result exceeds primitive bound')
    def unique(items):
        result = {}
        for key, value in items:
            if key in result:
                raise ValueError('Duplicate authored result field')
            result[key] = value
        return result
    value = json.loads(text[len(AUTHORED_PREFIX):], object_pairs_hook=unique)
    required = {'protocol', 'sourceKind', 'runId', 'phase', 'requestedFrames', 'fulfilledFrames',
                'workerInitialized', 'backendFramesCompleted', 'backendConsumptionObserved', 'disposeFulfilled',
                'assetsStopped', 'nativeQualified', 'metricPose', 'acquiredSamples', 'reason'}
    if type(value) is not dict or set(value) != required or value['protocol'] != 'walkthu-authored-worker-selftest/v1':
        raise ValueError('Unexpected authored result schema')
    if value['sourceKind'] != 'authored-packets-only' or type(value['acquiredSamples']) is not int or value['acquiredSamples'] != 0 or value['nativeQualified'] is not False or value['metricPose'] is not None:
        raise ValueError('Authored fixture must not claim acquired input or physical pose')
    if type(value['runId']) is not str or not 0 < len(value['runId']) <= 128 or type(value['reason']) is not str or len(value['reason']) > 128:
        raise ValueError('Unbounded authored run/reason')
    if value['phase'] not in ('waiting-assets', 'waiting-host', 'initializing', 'processing', 'closing',
                              'completed', 'failed', 'retired', 'unsupported'):
        raise ValueError('Unexpected authored phase')
    if type(value['requestedFrames']) is not int or value['requestedFrames'] != 2:
        raise ValueError('Authored fixture frame denominator changed')
    for key in ('fulfilledFrames', 'backendFramesCompleted'):
        count(value[key])
        if value[key] > 2:
            raise ValueError('Authored fulfilled count exceeds fixed denominator')
    for key in ('workerInitialized', 'backendConsumptionObserved', 'disposeFulfilled', 'assetsStopped'):
        if type(value[key]) is not bool:
            raise ValueError('Authored lifecycle/consumption observation must be boolean')
    return value


def original_flow_status(text):
    if not text.startswith(ORIGINAL_FLOW_PREFIX):
        return None
    if len(text) > 8192:
        raise ValueError('OriginalFlow marker exceeds primitive bound')
    def unique(items):
        value = {}
        for key, field in items:
            if key in value:
                raise ValueError('Duplicate OriginalFlow field')
            value[key] = field
        return value
    value = json.loads(text[len(ORIGINAL_FLOW_PREFIX):], object_pairs_hook=unique)
    required = {'protocol', 'phase', 'reason', 'generation', 'completedFrames', 'observations',
                'kernelReadyObserved', 'lastConsumedDerivedGridRecords', 'startupFramesNotAdmitted',
                'startupImuRecordsUnknown', 'retirements', 'captureCounterScope', 'captureGeneration',
                'transportAckSuccesses', 'transportAckFailures', 'frameAckSuccesses', 'imuAckSuccesses',
                'auxiliaryAckSuccesses', 'nativeQualified', 'metricPose'}
    if type(value) is not dict or set(value) != required or value['protocol'] != 'walkthu-cloud-original-flow-status/v1':
        raise ValueError('Unexpected OriginalFlow schema')
    if value['phase'] not in ('checking', 'waiting-model', 'initializing', 'ready', 'retiring', 'retired', 'failed', 'unavailable'):
        raise ValueError('Unexpected OriginalFlow phase')
    if type(value['reason']) is not str or re.fullmatch(r'[a-z0-9-]{1,96}', value['reason']) is None:
        raise ValueError('Unbounded OriginalFlow reason')
    for key in ('completedFrames', 'startupFramesNotAdmitted', 'startupImuRecordsUnknown', 'retirements'):
        count(value[key])
    for key in ('generation', 'observations', 'lastConsumedDerivedGridRecords', 'captureGeneration',
                'transportAckSuccesses', 'transportAckFailures', 'frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'):
        if value[key] is not None:
            count(value[key])
    if value['observations'] is not None and value['observations'] > 512:
        raise ValueError('OriginalFlow observation source bound')
    if value['lastConsumedDerivedGridRecords'] is not None and value['lastConsumedDerivedGridRecords'] > 64:
        raise ValueError('OriginalFlow grid source bound')
    capture_keys = ('captureGeneration', 'transportAckSuccesses', 'transportAckFailures',
                    'frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses')
    if value['captureCounterScope'] is None:
        if any(value[key] is not None for key in capture_keys):
            raise ValueError('Capture counts without scope')
    elif value['captureCounterScope'] == 'controller-instance-lifetime':
        if any(value[key] is None for key in capture_keys) or sum(value[key] for key in
                ('frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses')) != value['transportAckSuccesses']:
            raise ValueError('OriginalFlow capture ACK scope/total mismatch')
    else:
        raise ValueError('Unexpected capture lifetime scope')
    if type(value['kernelReadyObserved']) is not bool or value['nativeQualified'] is not False or value['metricPose'] is not None:
        raise ValueError('OriginalFlow marker cannot confer physical pose authority')
    return value


class OriginalFlowEvidence:
    """Actual callback transport evidence only; observations/convergence never prove pose."""
    def __init__(self):
        self.previous = None

    def accept(self, snapshot):
        if snapshot.is_selftest and snapshot.source_failed:
            return 'failed'
        value = snapshot.original_flow if snapshot.is_selftest else None
        if value is None:
            return 'pending'
        old = self.previous
        if old:
            for scope in ('generation', 'captureGeneration'):
                # Initial checking generation0 may legitimately advance once to initialization.
                if old[scope] is not None and old[scope] > 0 and value[scope] != old[scope]:
                    raise ValueError('OriginalFlow active generation changed')
            for key in ('completedFrames', 'startupFramesNotAdmitted', 'startupImuRecordsUnknown',
                        'retirements', 'transportAckSuccesses', 'transportAckFailures',
                        'frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'):
                if old[key] is not None and (value[key] is None or value[key] < old[key]):
                    raise ValueError('OriginalFlow callback count rewind')
        self.previous = value
        if snapshot.source_failed or value['phase'] in ('retiring', 'retired', 'failed') or value['retirements'] > 0 or (value['transportAckFailures'] or 0) > 0:
            return 'failed'
        if value['phase'] == 'ready' and value['kernelReadyObserved'] and value['captureCounterScope'] == 'controller-instance-lifetime' and value['transportAckFailures'] == 0 and all(
                value[key] is not None and value[key] > 0 for key in
                ('generation', 'captureGeneration', 'completedFrames', 'lastConsumedDerivedGridRecords', 'frameAckSuccesses', 'imuAckSuccesses')):
            return 'passed'
        if value['phase'] == 'waiting-model' and value['startupFramesNotAdmitted'] > 0:
            return 'unknown-model'
        if value['phase'] == 'unavailable':
            return 'unknown-unavailable'
        return 'pending'


class AuthoredEvidence:
    def __init__(self):
        self.previous = None

    def accept(self, snapshot):
        a = snapshot.authored if snapshot.is_selftest else None
        if a is None:
            return 'unknown'
        if self.previous:
            if a['runId'] != self.previous['runId'] or any(a[k] < self.previous[k] for k in ('fulfilledFrames', 'backendFramesCompleted')):
                raise ValueError('Authored run identity/counter changed')
        self.previous = a
        if a['phase'] in ('failed', 'retired'):
            return 'failed'
        if a['phase'] == 'completed':
            if a['fulfilledFrames'] != 2 or a['backendFramesCompleted'] != 2 or not all(a[k] is True for k in
                    ('workerInitialized', 'backendConsumptionObserved', 'disposeFulfilled', 'assetsStopped')):
                raise ValueError('Incomplete authored result falsely claims completion')
            return 'passed'
        return 'unknown'


class Snapshot:
    def __init__(self, text, package):
        if not isinstance(text, str) or len(text.encode('utf-8')) > MAX_XML or '<!' in text:
            raise ValueError('Untrusted or oversized UI dump')
        tree = ET.fromstring(text)
        if tree.tag != 'hierarchy':
            raise ValueError('Not a UI hierarchy')
        self.package = package
        self.nodes = list(tree.iter('node'))
        if len(self.nodes) > 4096:
            raise ValueError('UI node count bound exceeded')
        self.parents = {child: parent for parent in tree.iter() for child in parent}
        self.nodes = [n for n in self.nodes if n.get('package') == package]
        # Android sometimes exposes the same label in text and content-desc.
        self.texts = set(v for node in self.nodes for v in (node.get('text'), node.get('content-desc')) if v)
        captures = set()
        channels = set()
        workers = []
        authored = []
        original_flow = []
        authored_flow = []
        generic_flow = []
        for label in self.texts:
            match = CAPTURE.fullmatch(label)
            if match:
                captures.add(tuple(count(int(v)) for v in match.groups()))
            channel_match = CHANNELS.fullmatch(label)
            if channel_match:
                channels.add(tuple(count(int(v)) for v in channel_match.groups()))
            if label.startswith(WORKER_PREFIX):
                workers.append(worker_status(label))
            if label.startswith(AUTHORED_PREFIX):
                authored.append(authored_status(label))
            if label.startswith(ORIGINAL_FLOW_PREFIX):
                original_flow.append(original_flow_status(label))
            if label.startswith(AUTHORED_FLOW_PREFIX):
                authored_flow.append(authored_flow_status(label))
            if label.startswith(GENERIC_FLOW_PREFIX):
                generic_flow.append(generic_flow_status(label))
        if len(generic_flow) > 1:
            raise ValueError('Ambiguous generic authored diagnostics')
        if len(captures) > 1 or len(workers) > 1 or len(channels) > 1 or len(authored) > 1 or len(original_flow) > 1 or len(authored_flow) > 1:
            raise ValueError('Ambiguous self-test diagnostics')
        self.capture = next(iter(captures), None)
        self.channels = next(iter(channels), None)
        if self.capture and self.channels and (self.capture[2] != self.channels[2] or sum(self.channels[:2]) > self.capture[1]):
            raise ValueError('Capture channel/total ACK diagnostics inconsistent')
        self.worker = workers[0] if workers else None
        self.authored = authored[0] if authored else None
        self.original_flow = original_flow[0] if original_flow else None
        self.authored_flow = authored_flow[0] if authored_flow else None
        self.generic_flow = generic_flow[0] if generic_flow else None
        self.is_selftest = 'Indoor cloud self-test' in self.texts
        self.source_failed = any((SOURCE_PHASE.fullmatch(label) and label.split(' · ', 1)[0] in ('failed', 'denied')) for label in self.texts) or (
            'Camera source' in self.texts and bool(self.texts & {'failed', 'denied'}))

    def target(self, label):
        owners = {}
        for node in self.nodes:
            if label not in (node.get('text'), node.get('content-desc'), node.get('resource-id')):
                continue
            owner = node
            while owner is not None and owner.get('clickable') != 'true':
                owner = self.parents.get(owner)
            if owner is None or owner.get('package') != self.package or owner.get('enabled') != 'true':
                continue
            match = BOUNDS.fullmatch(owner.get('bounds', ''))
            if not match:
                raise ValueError('Malformed tap bounds')
            left, top, right, bottom = map(int, match.groups())
            if not 0 <= left < right <= 16384 or not 0 <= top < bottom <= 16384:
                raise ValueError('Invalid tap bounds')
            owners[id(owner)] = ((left + right) // 2, (top + bottom) // 2)
        if len(owners) > 1:
            raise ValueError('Ambiguous app tap target')
        return next(iter(owners.values()), None)


class Evidence:
    """One app-start scope. Rewinds cannot silently become a new successful run."""
    def __init__(self):
        self.capture_previous = None
        self.channels_previous = None
        self.worker_previous = None
        self.worker_retired = False

    def retire_worker(self):
        # Retiring after an observed result is not permission to admit a reset run.
        self.worker_retired = True

    def accept(self, snapshot):
        if not snapshot.is_selftest:
            return {'capture': 'unknown', 'worker': 'unknown'}
        c, w = snapshot.capture, None if self.worker_retired else snapshot.worker
        if c is not None:
            if self.capture_previous and any(a < b for a, b in zip(c, self.capture_previous)):
                raise ValueError('Capture counter rewind in same source run')
            self.capture_previous = c
        if snapshot.channels is not None:
            if self.channels_previous and any(a < b for a, b in zip(snapshot.channels, self.channels_previous)):
                raise ValueError('Capture channel ACK counter rewind')
            self.channels_previous = snapshot.channels
        if w is not None:
            if self.worker_previous:
                old = self.worker_previous
                if old['protocol'] != w['protocol']:
                    raise ValueError('Worker protocol changed in same source run')
                for scope in ('generation', 'captureGeneration'):
                    if old[scope] is not None and w[scope] != old[scope]:
                        raise ValueError('Worker/capture generation changed in same source run')
                for key in ('completedFrames', 'startupFramesNotAdmitted', 'startupImuRecordsUnknown',
                            'transportAckSuccesses', 'transportAckFailures', 'frameAckSuccesses', 'imuAckSuccesses', 'auxiliaryAckSuccesses'):
                    if old.get(key) is not None and w.get(key) is not None and w[key] < old[key]:
                        raise ValueError('Worker counter rewind in same source run')
            if w['captureGeneration'] is not None and w['captureGeneration'] > 0:
                self.worker_previous = w
        worker = 'unknown'
        if w is not None:
            if w['phase'] in ('failed', 'retired') or (w['transportAckFailures'] or 0) > 0:
                worker = 'failed'
            elif w['protocol'] == PROTOCOL and w['phase'] == 'ready' and w['kernelReadyObserved'] is True and w['generation'] is not None and w['captureGeneration'] is not None and w['captureGeneration'] > 0 and all(
                    w[key] is not None and w[key] > 0 for key in
                    ('completedFrames', 'lastConsumedDerivedGridRecords', 'transportAckSuccesses', 'frameAckSuccesses', 'imuAckSuccesses')) and w['transportAckFailures'] == 0:
                worker = 'passed'
        return {
            'capture': 'failed' if snapshot.source_failed else ('failed' if c[2] else 'passed' if c[0] > 0 and snapshot.channels is not None and snapshot.channels[0] > 0 and snapshot.channels[1] > 0 else 'unknown') if c else 'unknown',
            'worker': worker,
        }



def native_worker_outcome(snapshot):
    """A source-declared missing model is an UNKNOWN result, never a pose failure fix."""
    if not snapshot.is_selftest:
        return 'pending'
    if snapshot.source_failed or snapshot.evaluation['worker'] == 'failed':
        return 'failed'
    if snapshot.evaluation['worker'] == 'passed':
        return 'passed'
    w = snapshot.worker
    if w is not None and w['phase'] == 'waiting-model' and w['startupFramesNotAdmitted'] is not None and w['startupFramesNotAdmitted'] > 0:
        return 'unknown-model'
    if w is not None and w['phase'] == 'unavailable':
        return 'unknown-unavailable'
    return 'pending'


def collection_outcome(statuses, complete):
    if 'failed' in statuses:
        return 'failed'
    if complete:
        return 'passed' if all(v == 'passed' for v in statuses) else 'completed-with-unknown'
    return 'unknown'


def collect(command, device, package, publish, include_original_flow=False, include_authored_original_flow=False, generic_binding=None):
    """Runs under caller's smoke deadline and command/group cleanup, with fresh UI dumps.

    No APK fixture or adb process exit can manufacture a completed result. Partial states
    are published before each risky operation and retained when the smoke budget ends.
    """
    result = {'protocol': 'walkthu-cloud-selftest-collection/v6' if generic_binding is not None else 'walkthu-cloud-selftest-collection/v5' if include_authored_original_flow else 'walkthu-cloud-selftest-collection/v4' if include_original_flow else 'walkthu-cloud-selftest-collection/v3', 'status': 'pending',
              'capture_ack': 'unknown', 'worker': 'unknown', 'authored_worker': 'unknown', 'capture_stopped': 'unknown',
              'worker_stopped': 'unknown', 'returned_to_menu': 'unknown', 'snapshots': 0,
              'physical_accuracy': None, 'native_qualified': False, 'step': 'selftest-menu'}
    if include_original_flow:
        result['original_flow'] = 'unknown'
    if include_authored_original_flow:
        result['authored_original_flow'] = 'unknown'
    generic_evidence = GenericFlowEvidence(generic_binding) if generic_binding is not None else None
    if generic_evidence is not None:
        result['authored_generic_flow'] = 'unknown'
        result['generic_expected_binding'] = dict(generic_binding)
    authored_flow_evidence = AuthoredFlowEvidence()
    evidence = Evidence()
    authored_evidence = AuthoredEvidence()
    original_flow_evidence = OriginalFlowEvidence()
    stage = {'authored': False, 'original_flow': False, 'authored_flow': False, 'generic_flow': False}
    publish(dict(result))

    def observe():
        if result['snapshots'] >= 64:
            raise TimeoutError('Self-test UI observation count reached; result remains unknown')
        index = result['snapshots'] + 1
        result['snapshots'] = index
        # Fresh dump file on every request. A failed dump must never reuse a prior XML.
        remote = '/data/local/tmp/walkthu-selftest-%d.xml' % index
        command(device + ['shell', 'uiautomator', 'dump', '--compressed', remote], 'ui-dump-%d' % index)
        raw = command(device + ['exec-out', 'cat', remote], 'ui-xml-%d' % index)
        snapshot = Snapshot(raw, package)
        actual = evidence.accept(snapshot)
        snapshot.evaluation = actual
        result['source_failure_observed'] = result.get('source_failure_observed', False) or snapshot.source_failed
        if snapshot.capture is not None:
            result['capture_counters'] = list(snapshot.capture)
            result['capture_channel_counters'] = list(snapshot.channels) if snapshot.channels is not None else None
            result['capture_ack'] = actual['capture']
        if snapshot.worker is not None and not evidence.worker_retired:
            result['worker_diagnostic'] = snapshot.worker
            result['worker'] = actual['worker']
        if stage['authored']:
            snapshot.authored_evaluation = authored_evidence.accept(snapshot)
            result['authored_worker'] = snapshot.authored_evaluation
            if snapshot.authored is not None:
                result['authored_worker_diagnostic'] = snapshot.authored
        if stage['original_flow']:
            snapshot.original_flow_evaluation = original_flow_evidence.accept(snapshot)
            if snapshot.original_flow is not None:
                result['original_flow_diagnostic'] = snapshot.original_flow
            result['original_flow'] = snapshot.original_flow_evaluation if snapshot.original_flow_evaluation in ('passed', 'failed') else 'unknown'
        if stage['authored_flow']:
            result['authored_original_flow'] = authored_flow_evidence.accept(snapshot.authored_flow if snapshot.is_selftest else None)
            if snapshot.authored_flow is not None:
                result['authored_original_flow_diagnostic'] = snapshot.authored_flow
        if stage['generic_flow']:
            result['authored_generic_flow'] = generic_evidence.accept(snapshot.generic_flow if snapshot.is_selftest else None)
            if snapshot.generic_flow is not None:
                result['authored_generic_flow_diagnostic'] = snapshot.generic_flow
        publish(dict(result))
        return snapshot

    def wait(predicate, step):
        result['step'] = step
        publish(dict(result))
        while True:
            snapshot = observe()
            if snapshot.is_selftest and predicate(snapshot):
                return snapshot
            time.sleep(.5)

    def tap(snapshot, label):
        target = snapshot.target(label)
        if target is None:
            raise ValueError('App target unavailable: ' + label)
        command(device + ['shell', 'input', 'tap', str(target[0]), str(target[1])], 'ui-tap-%d' % result['snapshots'])

    try:
        menu = wait(lambda s: s.target('Open capture diagnostics') is not None and s.target('Open offline Basalt') is not None, 'selftest-menu')
        tap(menu, 'Open capture diagnostics')
        ready = wait(lambda s: s.target('Start sources') is not None or s.source_failed or
                     'Indoor capture unavailable in this build' in s.texts, 'capture-start-control')
        current = ready
        if ready.target('Start sources') is not None:
            tap(ready, 'Start sources')
            current = wait(lambda s: s.evaluation['capture'] in ('passed', 'failed'), 'native-frame-and-ack')
        result['capture_ack'] = current.evaluation['capture']
        if current.target('Stop sources') is not None:
            tap(current, 'Stop sources')
            current = wait(lambda s: s.target('Start sources') is not None, 'capture-stopped')
            result['capture_stopped'] = 'observed-ui-stopped-not-native-closed-proof'
        else:
            result['capture_stopped'] = 'no-running-control-observed'
        tap(current, 'Close')
        menu = wait(lambda s: s.target('Open offline Basalt') is not None, 'capture-closed-menu')
        tap(menu, 'Open offline Basalt')
        optin = wait(lambda s: s.target('☐ Use experimental camera tracking') is not None, 'worker-explicit-opt-in')
        tap(optin, '☐ Use experimental camera tracking')
        ready = wait(lambda s: s.target('Start camera') is not None or
                     native_worker_outcome(s) in ('unknown-unavailable', 'failed'), 'worker-camera-start-control')
        current = ready
        if ready.target('Start camera') is not None:
            if ready.worker is not None and (ready.worker['completedFrames'] or 0) > 0:
                raise ValueError('Acquired Worker results before explicit camera start')
            tap(ready, 'Start camera')
            current = wait(lambda s: native_worker_outcome(s) != 'pending', 'actual-worker-frame-result-or-source-unknown')
        outcome = native_worker_outcome(current)
        result['worker_outcome'] = outcome
        result['worker'] = outcome if outcome in ('passed', 'failed') else 'unknown'
        # This UNKNOWN belongs to acquired metadata. The next test's authored model
        # cannot supply missing native K, extrinsics or acquisition-clock evidence.
        evidence.retire_worker()
        if current.target('Stop camera') is not None:
            tap(current, 'Stop camera')
            current = wait(lambda s: s.target('☐ Use experimental camera tracking') is not None, 'worker-stopped-opt-in-withdrawn')
            result['worker_stopped'] = 'observed-opt-in-withdrawn-not-native-closed-proof'
        else:
            result['worker_stopped'] = 'no-running-control-observed'
        tap(current, 'Close')
        menu = wait(lambda s: s.target('Run authored Worker check') is not None, 'separate-authored-worker-menu')
        stage['authored'] = True
        tap(menu, 'Run authored Worker check')
        authored = wait(lambda s: s.authored is not None and s.authored['phase'] in
                        ('completed', 'failed', 'retired', 'unsupported'), 'actual-authored-worker-result')
        result['authored_worker'] = authored.authored_evaluation
        stage['authored'] = False  # Completed authored evidence cannot be overwritten by the later menu.
        tap(authored, 'Close')
        menu = wait(lambda s: s.target('Open capture diagnostics') is not None and s.target('Open offline Basalt') is not None, 'returned-to-menu')
        result['returned_to_menu'] = 'observed'
        if include_original_flow:
            if menu.target('Experimental camera tracking') is None:
                result['original_flow_outcome'] = 'unknown-route-not-present'
            else:
                tap(menu, 'Experimental camera tracking')
                stage['original_flow'] = True
                optin = wait(lambda s: s.target('☐ Use experimental camera tracking') is not None, 'original-flow-explicit-opt-in')
                tap(optin, '☐ Use experimental camera tracking')
                current = wait(lambda s: s.target('Start camera') is not None or s.original_flow_evaluation in
                               ('unknown-unavailable', 'failed'), 'original-flow-start-control')
                if current.target('Start camera') is not None:
                    if current.original_flow and current.original_flow['completedFrames'] > 0:
                        raise ValueError('OriginalFlow completion before explicit capture start')
                    tap(current, 'Start camera')
                    current = wait(lambda s: s.original_flow_evaluation != 'pending', 'original-flow-actual-result-or-unknown')
                result['original_flow_outcome'] = current.original_flow_evaluation
                result['original_flow'] = current.original_flow_evaluation if current.original_flow_evaluation in ('passed', 'failed') else 'unknown'
                stage['original_flow'] = False
                if current.target('Stop camera') is not None:
                    tap(current, 'Stop camera')
                    current = wait(lambda s: s.target('☐ Use experimental camera tracking') is not None, 'original-flow-stop-withdrawn')
                    result['original_flow_stopped'] = 'observed-ui-withdrawn-not-native-closed-proof'
                tap(current, 'Close')
                menu = wait(lambda s: s.target('Open capture diagnostics') is not None, 'original-flow-returned-menu')
        if include_authored_original_flow:
            if menu.target('Run authored OriginalFlow check') is None:
                result['authored_original_flow_outcome'] = 'unknown-route-not-present'
            else:
                stage['authored_flow'] = True
                tap(menu, 'Run authored OriginalFlow check')
                current = wait(lambda s: s.authored_flow is not None and s.authored_flow['phase'] in
                               ('completed', 'failed', 'cancelled'), 'authored-original-flow-wire-result')
                result['authored_original_flow_outcome'] = result['authored_original_flow']
                stage['authored_flow'] = False
                tap(current, 'Close')
                menu = wait(lambda s: s.target('Open capture diagnostics') is not None, 'authored-original-flow-returned-menu')
        if generic_evidence is not None:
            if menu.target('Run authored generic Worker check') is None:
                result['authored_generic_flow_outcome'] = 'unknown-route-not-present'
            else:
                stage['generic_flow'] = True
                tap(menu, 'Run authored generic Worker check')
                current = wait(lambda s: s.generic_flow is not None and s.generic_flow['phase'] in
                               ('completed', 'failed', 'cancelled'), 'authored-generic-flow-wire-result')
                result['authored_generic_flow_outcome'] = result['authored_generic_flow']
                stage['generic_flow'] = False
                tap(current, 'Close')
                wait(lambda s: s.target('Open capture diagnostics') is not None, 'authored-generic-flow-returned-menu')
        statuses = (result['capture_ack'], result['worker'], result['authored_worker'])
        if include_original_flow:
            statuses += (result['original_flow'],)
        if include_authored_original_flow:
            statuses += ('passed' if result['authored_original_flow'] == 'passed-authored-wire-only' else result['authored_original_flow'],)
        if generic_evidence is not None:
            statuses += ('passed' if result['authored_generic_flow'] == 'passed-authored-generic-wire-only' else result['authored_generic_flow'],)
        result['status'] = collection_outcome(statuses, complete=True)
        result['step'] = 'complete'
    except TimeoutError:
        statuses = (result['capture_ack'], result['worker'], result['authored_worker'])
        if include_authored_original_flow:
            statuses += ('passed' if result['authored_original_flow'] == 'passed-authored-wire-only' else result['authored_original_flow'],)
        if generic_evidence is not None:
            statuses += ('passed' if result['authored_generic_flow'] == 'passed-authored-generic-wire-only' else result['authored_generic_flow'],)
        result['status'] = collection_outcome(statuses + ((result['original_flow'],) if include_original_flow else ()), complete=False)
        result['reason'] = 'bounded-observation-ended-without-complete-evidence'
        raise
    except BaseException:
        result['status'] = 'failed'
        result['reason'] = 'execution-or-selftest-contract-failure'
        raise
    finally:
        publish(dict(result))
    return result
