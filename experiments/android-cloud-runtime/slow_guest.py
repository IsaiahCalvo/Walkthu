"""Conditional owned userdebug guest initialization, never a device/boot qualification.

Build.HW_TIMEOUT_MULTIPLIER is read by a fresh zygote. Ordinary emulator -prop
vendor-prefixing and late Settings.Global observation cannot substitute for it.
"""


def prepare_timeout(command, device, multiplier):
    if type(multiplier) is not int or not 2 <= multiplier <= 100:
        raise ValueError('Fixed engineering multiplier must be integer2..100')
    result = {'status': 'unknown', 'requested_multiplier': multiplier,
              'original_property': None, 'readback_property': None,
              'zygote_stop_attempted': False, 'zygote_restart_observed': False,
              'boot_or_Worker_qualification': 'unknown', 'native_qualified': False,
              'new_Java_Build_value': 'source-predicted-only-not-measured'}
    stopped = False
    def shell(args, label):
        return command(device + ['shell'] + args, 'slow-guest-' + label, timeout_seconds=30)
    try:
        original = shell(['getprop', 'ro.hw_timeout_multiplier'], 'original-property')
        if len(original) > 256:
            raise ValueError('Unbounded guest property observation')
        result['original_property'] = original
        if original:
            if original == str(multiplier):
                result.update(status='existing-requested-multiplier-observed',
                    readback_property=original, reason='existing-immutable-property-observed-no-mutation')
                return result
            result['reason'] = 'existing-readonly-property-not-overwritten'
            return result
        if shell(['getprop', 'ro.build.type'], 'build-type') != 'userdebug' or shell(
                ['getprop', 'ro.debuggable'], 'debuggable') != '1':
            result['reason'] = 'debug-guest-capability-unconfirmed'
            return result
        command(device + ['root'], 'slow-guest-adb-root', timeout_seconds=30)
        command(device + ['wait-for-device'], 'slow-guest-root-reconnect', timeout_seconds=30)
        if shell(['id', '-u'], 'actual-root-uid') != '0':
            result['reason'] = 'actual-root-shell-not-observed'
            return result
        if shell(['getprop', 'init.svc.zygote'], 'zygote-before') != 'running':
            result['reason'] = 'zygote-running-state-unconfirmed'
            return result
        stopped = True
        result['zygote_stop_attempted'] = True
        shell(['stop', 'zygote'], 'stop-zygote')
        if shell(['getprop', 'init.svc.zygote'], 'zygote-stopped') != 'stopped':
            result['reason'] = 'zygote-stop-unconfirmed'
            return result
        if shell(['getprop', 'ro.hw_timeout_multiplier'], 'recheck-property'):
            result['reason'] = 'readonly-property-was-set-concurrently'
            return result
        shell(['setprop', 'ro.hw_timeout_multiplier', str(multiplier)], 'set-new-property')
        value = shell(['getprop', 'ro.hw_timeout_multiplier'], 'property-readback')
        result['readback_property'] = value
        if value != str(multiplier):
            result['reason'] = 'property-readback-mismatch'
            return result
        result.update(status='conditional-override-observed', reason='guest-property-readback-before-new-zygote')
    except BaseException as failure:
        result.update(status='unknown', reason='guest-configuration-command-failed', error_type=type(failure).__name__)
    finally:
        if stopped:
            try:
                shell(['start', 'zygote'], 'always-start-zygote')
                running = shell(['getprop', 'init.svc.zygote'], 'zygote-restarted') == 'running'
                result['zygote_restart_observed'] = running
                if not running:
                    result.update(status='failed', reason='zygote-restart-unconfirmed')
            except BaseException as failure:
                result.update(status='failed', reason='zygote-restart-command-failed', restart_error_type=type(failure).__name__)
    return result
