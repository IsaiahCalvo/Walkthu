"""MIT. Two independent instrumentation results within ONE existing900s phase.

Source-only until a new APK/guest binding is admitted. Raw journal/log retention
and new-only teardown must be separately rebound before any guest can execute.
"""
import json
import pathlib
import re
from native_smoke import parse as parse_abi1
from failure_observation import failed_instrumentation_observation

PACKAGE = 'org.walkthu.basalt.dualsmoke'
ABI1_COMPONENT = PACKAGE + '/expo.modules.walkthunativebasalt.CloudSmoke'
V2_COMPONENT = PACKAGE + '/expo.modules.walkthunativebasalt.DirectV2Smoke'


def parse_v2(text, binding):
    if not isinstance(text, str) or len(text.encode('utf-8')) > 65536:
        raise ValueError('bounded-instrumentation-output-required')
    result, codes = {}, []
    for line in text.splitlines():
        if line.startswith('INSTRUMENTATION_RESULT: '):
            key, separator, value = line[len('INSTRUMENTATION_RESULT: '):].partition('=')
            if not separator or key in result:
                raise ValueError('duplicate-or-malformed-instrumentation-field')
            result[key] = value
        elif line.startswith('INSTRUMENTATION_CODE: '):
            codes.append(line[len('INSTRUMENTATION_CODE: '):])
    required = {'walkthu_v2_status', 'artifact_sha256', 'case_sha256', 'source_receipt_sha256', 'facade_sha256',
                'jni_calls', 'emissions', 'witnesses', 'private_journal_sha256', 'destroyed',
                'Service_qualified', 'native_qualified', 'hardware_qualified'}
    if (codes != ['-1'] or set(result) != required
            or result['walkthu_v2_status'] != 'passed-public8-android-direct-jni-only'
            or result['jni_calls'] != '19' or result['emissions'] != '8' or result['witnesses'] != '8'
            or result['destroyed'] != 'true'
            or any(result[k] != 'false' for k in ('Service_qualified', 'native_qualified', 'hardware_qualified'))):
        raise ValueError('actual-V2-direct-terminal-denominators-and-scope-required')
    for key in ('artifact_sha256', 'case_sha256', 'source_receipt_sha256', 'facade_sha256'):
        if result[key] != binding[key] or not re.fullmatch('[0-9a-f]{64}', result[key]):
            raise ValueError('current-independent-V2-artifact-case-facade-source-binding')
    if not re.fullmatch('[0-9a-f]{64}', result['private_journal_sha256']):
        raise ValueError('actual-V2-private-journal-required')
    return {'status': 'passed', 'qualification': 'public8-android-direct-JNIv2-only',
            'jni_calls': 19, 'emissions': 8, 'witnesses': 8, 'destroyed': True,
            **{key: result[key] for key in ('artifact_sha256', 'case_sha256', 'source_receipt_sha256', 'facade_sha256', 'private_journal_sha256')},
            'Service_qualified': False, 'native_qualified': False, 'hardware_qualified': False}


def collect(command, device, package, publish, **kwargs):
    if package != PACKAGE or any(kwargs.values()):
        raise ValueError('new-exact-dual-package-only')
    binding = json.loads(pathlib.Path(__file__).with_name('dual-binding.json').read_bytes())
    result = {'status': 'running', 'separate_runtime_scopes': {}, 'native_qualified': False}
    publish(result)
    # The command implementation already enforces one unchanged phase_deadline.
    # Neither test starts a new900s phase. Always attempt the second test after
    # a failed first result when time remains; preserve both actual outcomes.
    for label, component, parse, expected in [
        ('abi1', ABI1_COMPONENT, parse_abi1, binding['abi1']),
        ('direct_v2', V2_COMPONENT, parse_v2, binding['direct_v2']),
    ]:
        observed = None
        try:
            observed = command(device + ['shell', 'am', 'instrument', '-w', '-r', component],
                'dual-' + label + '-instrumentation', allow_failure=True, return_observation=True)
            if observed['exit'] != 0:
                raise ValueError('instrumentation-adb-terminal-failed')
            result['separate_runtime_scopes'][label] = parse(observed['text'], expected)
        except BaseException as error:
            result['separate_runtime_scopes'][label] = {'status': 'failed-or-unknown', 'failure_class': type(error).__name__,
                'instrumentation_failure': failed_instrumentation_observation(
                    observed.get('text') if isinstance(observed, dict) else None, label,
                    observed.get('exit') if isinstance(observed, dict) else None)}
        publish(result)
    result['status'] = 'passed' if all(v['status'] == 'passed' for v in result['separate_runtime_scopes'].values()) else 'failed'
    publish(result)
    return result
