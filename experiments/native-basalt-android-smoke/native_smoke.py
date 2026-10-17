"""MIT. Collector for a separately bound private warm guest, not a boot wrapper.

Input/output stays in the root runtime's existing bounded command interface.
Never attach this collector to an unbound SDK/APK or a host-global adb server.
"""
import json
import pathlib
import re

PACKAGE = 'org.walkthu.basalt.cloudsmoke'
COMPONENT = PACKAGE + '/expo.modules.walkthunativebasalt.CloudSmoke'


def parse(text, binding):
    if not isinstance(text, str) or len(text.encode('utf-8')) > 65536:
        raise ValueError('bounded-instrumentation-output-required')
    result = {}
    code = []
    for line in text.splitlines():
        if line.startswith('INSTRUMENTATION_RESULT: '):
            key, separator, value = line[len('INSTRUMENTATION_RESULT: '):].partition('=')
            if not separator or key in result:
                raise ValueError('duplicate-or-malformed-instrumentation-field')
            result[key] = value
        elif line.startswith('INSTRUMENTATION_CODE: '):
            code.append(line[len('INSTRUMENTATION_CODE: '):])
    if code != ['-1'] or result.get('walkthu_status') != 'passed-public8-android-service-native-only':
        raise ValueError('actual-instrumentation-terminal-pass-required')
    required = {'walkthu_status', 'calls', 'emissions', 'max_call_ms', 'independent_kill_zero_absence',
                'artifact_sha256', 'case_sha256', 'private_journal_sha256', 'native_qualified', 'hardware_qualified'}
    if set(result) != required or result['calls'] != '18' or result['emissions'] != '8':
        raise ValueError('exact-operation-emission-denominator-required')
    for key in ['artifact_sha256', 'case_sha256']:
        if result[key] != binding[key]:
            raise ValueError('actual-installed-smoke-binding-mismatch')
    if not re.fullmatch('[0-9a-f]{64}', result['private_journal_sha256']):
        raise ValueError('private-actual-journal-digest-required')
    if result['native_qualified'] != 'false' or result['hardware_qualified'] != 'false':
        raise ValueError('no-physical-qualification')
    if result['independent_kill_zero_absence'] not in ['true', 'false', 'unknown']:
        raise ValueError('independent-process-observation-required')
    if not result['max_call_ms'].isdecimal():
        raise ValueError('actual-elapsed-observation-required')
    return {'status': 'passed', 'qualification': 'public8-android-service-native-only', 'calls': 18, 'emissions': 8,
            'max_call_ms': int(result['max_call_ms']), 'independent_kill_zero_absence': result['independent_kill_zero_absence'],
            'artifact_sha256': result['artifact_sha256'], 'case_sha256': result['case_sha256'],
            'private_journal_sha256': result['private_journal_sha256'], 'native_qualified': False, 'hardware_qualified': False,
            'RN_module_executed': False, 'frontend_witness_v2': False}


def collect(command, device, package, publish, **kwargs):
    if package != PACKAGE or any(kwargs.values()):
        raise ValueError('separate-smoke-package-no-legacy-camera-lanes')
    binding = json.loads(pathlib.Path(__file__).with_name('smoke-binding.json').read_text())
    publish({'status': 'running-public8-android-service-native-only', 'native_qualified': False})
    text = command(device + ['shell', 'am', 'instrument', '-w', '-r', COMPONENT], 'native-public8-instrumentation')
    result = parse(text, binding)
    publish(result)
    return result
