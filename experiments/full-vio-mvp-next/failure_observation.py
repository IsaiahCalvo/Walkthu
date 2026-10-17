"""MIT. Bounded safe failed-marker observations; never a native proof parser."""
import hashlib

STAGES = frozenset({'read-public-case','authored-continuity-reader-controls','connect-production-client',
    'fresh-private-journal','authored-witness-reader-controls','fixed-extracted-ELF-load','model-input-decode',
    'model-calibration-hash','model-config-hash','model-parent-create','model-parent-permissions',
    'model-parent-postcheck','direct-create','create','creation','submit','pump','close'})
CLASSES = frozenset({'IllegalStateException','IllegalArgumentException','SecurityException','IOException',
    'ErrnoException','JSONException','UnsatisfiedLinkError','NoClassDefFoundError','RuntimeException',
    'OutOfMemoryError','Exception','AssertionError'})


def failed_instrumentation_observation(text, label, adb_exit):
    result = {'schema':'walkthu-safe-failed-android-instrumentation/v1','status':'unknown',
        'failureStage':None,'failureClass':None,'completedCalls':None,'emissions':None,'witnesses':None,
        'destroyed':None,'liveHandleAtFailure':None,'instrumentationCode':None,
        'outputSha256':None,'outputBytes':None,'adbExit':adb_exit if type(adb_exit)is int and -255<=adb_exit<=255 else None,
        'nativeEntryCount':None,'nativeRuntimeQualified':False,'Level1Proof':False,'ServiceQualified':False,
        'counterSemantics':'recorded-completed-returns-not-JNI-entry-attempts'}
    if type(text)is not str or label not in ('abi1','direct_v2'):
        return result
    try:
        raw = text.encode('utf-8', errors='strict')
    except UnicodeError:
        return result
    if len(raw)>65536:
        return result
    result.update(outputSha256=hashlib.sha256(raw).hexdigest(),outputBytes=len(raw))
    values, codes = {}, []
    for line in text.splitlines():
        if line.startswith('INSTRUMENTATION_RESULT: '):
            key, sep, value = line[len('INSTRUMENTATION_RESULT: '):].partition('=')
            if not sep or key in values:
                return result
            values[key] = value
        elif line.startswith('INSTRUMENTATION_CODE: '):
            codes.append(line[len('INSTRUMENTATION_CODE: '):])
        elif line.strip():
            # Framework messages/paths/stack traces stay in the original external output.
            return result
    v2 = label == 'direct_v2'
    status_key, counter_key = ('walkthu_v2_status','jni_calls') if v2 else ('walkthu_status','calls')
    required = {status_key,'failure_stage','failure_class',counter_key,'emissions'} | ({'witnesses'} if v2 else set())
    allowed = required | ({'destroyed','live_handle_at_failure'} if v2 else set())
    expected = 'failed-public8-android-direct-jni-only' if v2 else 'failed-public8-android-service-native-only'
    if codes != ['0'] or not required<=set(values)<=allowed or values[status_key]!=expected:
        return result
    counts = {}
    for key, maximum in ((counter_key,64),('emissions',8),('witnesses',8)):
        if key not in values:
            continue
        value = values[key]
        if len(value)>2 or not value.isascii() or not value.isdecimal() or str(int(value))!=value or not 0<=int(value)<=maximum:
            return result
        counts[key] = int(value)
    if counts['emissions']>counts[counter_key] or counts.get('witnesses',0)>counts[counter_key]:
        return result
    for key in ('destroyed','live_handle_at_failure'):
        if key in values and values[key] not in ('true','false'):
            return result
    if values.get('destroyed')=='true' and values.get('live_handle_at_failure')=='true':
        return result
    result.update(status='failed-marker-observed',failureStage=values['failure_stage'] if values['failure_stage']in STAGES else None,
        failureClass=values['failure_class'] if values['failure_class']in CLASSES else None,
        completedCalls={'counter':counter_key,'value':counts[counter_key]},emissions=counts['emissions'],
        witnesses=counts.get('witnesses'),instrumentationCode=0,
        destroyed=None if 'destroyed'not in values else values['destroyed']=='true',
        liveHandleAtFailure=None if 'live_handle_at_failure'not in values else values['live_handle_at_failure']=='true')
    return result
