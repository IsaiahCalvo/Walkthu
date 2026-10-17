"""MIT. Exact production Service instrumentation terminal, never a proof alone."""
import re
PACKAGE = 'org.walkthu.basalt.v2servicesmoke'
COMPONENT = PACKAGE + '/expo.modules.walkthunativebasalt.ServiceV2Smoke'


def parse(text, binding):
    if type(text) is not str or len(text.encode()) > 65536: raise ValueError('bounded-instrumentation-result')
    result, codes = {}, []
    for line in text.splitlines():
        if line.startswith('INSTRUMENTATION_RESULT: '):
            key, sep, value = line[len('INSTRUMENTATION_RESULT: '):].partition('=')
            if not sep or key in result: raise ValueError('duplicate-or-malformed-result')
            result[key] = value
        elif line.startswith('INSTRUMENTATION_CODE: '): codes.append(line[len('INSTRUMENTATION_CODE: '):])
    keys = {'walkthu_v2_service_status','calls','emissions','witnesses','private_service_pid','private_service_start_ticks',
            'max_call_ms','artifact_sha256','case_sha256','level1_proof_sha256','private_journal_sha256',
            'native_closed','binder_death_observed','old_process_absent','RN_module_exercised','native_qualified','hardware_qualified'}
    if codes != ['-1'] or set(result) != keys or result['walkthu_v2_service_status'] != 'passed-public8-android-production-v2-service-only':
        raise ValueError('exact-actual-Service-terminal-required')
    for key, value in [('calls','18'),('emissions','8'),('witnesses','8'),('native_closed','true'),
                       ('binder_death_observed','true'),('old_process_absent','true'),('RN_module_exercised','false'),
                       ('native_qualified','false'),('hardware_qualified','false')]:
        if result[key] != value: raise ValueError('actual-Service-count-close-scope')
    for key in ('artifact_sha256','case_sha256','level1_proof_sha256'):
        if not re.fullmatch('[0-9a-f]{64}',result[key]) or result[key] != binding[key]: raise ValueError('actual-Service-binding')
    if not re.fullmatch('[0-9a-f]{64}',result['private_journal_sha256']): raise ValueError('actual-private-journal-digest')
    for key in ('private_service_pid','private_service_start_ticks','max_call_ms'):
        if not re.fullmatch('0|[1-9][0-9]*',result[key]): raise ValueError('canonical-observed-counter')
    if int(result['private_service_pid']) <= 0: raise ValueError('actual-private-Service-PID')
    return {'status':'passed','qualification':'public8-production-V2-ServiceClient-only',
        **result,'native_qualified':False,'hardware_qualified':False,'RN_module_exercised':False}
