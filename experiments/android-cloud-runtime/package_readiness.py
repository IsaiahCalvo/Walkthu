"""Actual PackageManager/installed APK inspection before an optional install.

The callback returns explicit native command exit/text observations. No process
start, transferred file, staged session or boot property substitutes for install.
Raw package paths are external diagnostic metadata, never a pose authority.
"""
import re


def checked(observation):
    if (not isinstance(observation, dict) or type(observation.get('exit')) is not int
            or not isinstance(observation.get('text'), str)
            or len(observation['text'].encode('utf-8')) > 1024 * 1024):
        raise ValueError('Bounded actual command exit/text required')
    if observation['exit'] != 0:
        raise RuntimeError('Package observation command failed')
    return observation['text'].strip()


def canonical_path(value, prefix):
    if (not isinstance(value, str) or not value.startswith(prefix)
            or len(value) > 512 or not re.fullmatch(r'[A-Za-z0-9._@+=/~\-]+', value)
            or any(x in ('', '.', '..') for x in value.split('/')[1:])):
        raise ValueError('Unsafe/unsupported actual package path')
    return value


def hash_observation(text, path):
    # Exact filename binding matters: a matching digest for some other file is
    # insufficient, as is an empty/failed sha256sum invocation.
    match = re.fullmatch(r'([0-9a-f]{64})[ \t]+\*?([^\r\n]+)', text)
    if not match or match[2] != path:
        raise ValueError('SHA256 output does not bind the inspected path')
    return match[1]


def require_install_success(text):
    if not isinstance(text, str) or text.strip().splitlines()[-1:] != ['Success']:
        raise RuntimeError('Install did not provide exact terminal Success')


def inspect(command, package, expected_sha256, allowed_previous_sha256=()):
    """One bounded observation sequence; caller owns time/resources/cleanup.

    Returns a decision, not an installation operation. Unexpected installed bytes
    fail closed instead of overwriting them. Existing pushed bytes can avoid a
    repeat transfer, but still require a real subsequent install terminal result.
    """
    if not re.fullmatch(r'[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+', package):
        raise ValueError('Exact package identifier required')
    if not re.fullmatch('[0-9a-f]{64}', expected_sha256):
        raise ValueError('Exact immutable APK SHA256 required')
    if (not isinstance(allowed_previous_sha256, (list, tuple))
            or len(allowed_previous_sha256) > 4
            or any(not isinstance(x, str) or not re.fullmatch('[0-9a-f]{64}', x)
                   for x in allowed_previous_sha256)
            or len(set(allowed_previous_sha256)) != len(allowed_previous_sha256)):
        raise ValueError('Bounded exact previous owned-APK allowlist required')
    service = checked(command(['service', 'check', 'package'], 'package-service'))
    if service == 'Service package: not found':
        return {'status': 'package-service-unavailable', 'install_decision': 'unknown',
                'native_qualified': False}
    if service != 'Service package: found':
        raise ValueError('Unknown PackageManager service observation')
    path_result = command(['pm', 'path', package], 'installed-package-path')
    # Android 15 displayPackageFilePath explicitly returns 1 with no output
    # when that package is absent. This one source-backed case is distinct
    # from arbitrary command failure, timeout, crash or an empty exit-0 path.
    absent = (isinstance(path_result, dict) and type(path_result.get('exit')) is int
              and path_result['exit'] == 1 and path_result.get('text') == '')
    paths = '' if absent else checked(path_result)
    if not absent and not paths:
        raise ValueError('Empty exit0 is not source-defined package absence')
    if paths:
        lines = paths.splitlines()
        if len(lines) != 1 or not lines[0].startswith('package:'):
            raise ValueError('Unsupported split/ambiguous installed package')
        path = canonical_path(lines[0][len('package:'):], '/data/app/')
        if not path.endswith('/base.apk'):
            raise ValueError('Expected monolithic package base.apk')
        observed = hash_observation(checked(command(
            ['toybox', 'sha256sum', path], 'installed-package-sha256')), path)
        if observed != expected_sha256:
            if observed in allowed_previous_sha256:
                return {'status': 'known-previous-owned-apk-verified',
                        'install_decision': 'replace-known-previous-apk',
                        'installed_apk_path': path, 'previous_sha256': observed,
                        'native_qualified': False,
                        'note': 'Only this exact declared previous artifact may be replaced; Android still checks signer.'}
            raise ValueError('Installed package APK differs; do not overwrite')
        return {'status': 'installed-exact-apk-verified', 'install_decision': 'skip-install',
                'installed_apk_path': path, 'sha256': observed, 'native_qualified': False,
                'note': 'Exact base APK bytes also bind its included signer; runtime execution still unobserved.'}
    staged = checked(command(['find', '/data/local/tmp', '-maxdepth', '1', '-type',
                              'f', '-name', "'*.apk'"], 'pushed-apk-inventory'))
    candidates = staged.splitlines() if staged else []
    if len(candidates) > 16 or len(set(candidates)) != len(candidates):
        raise ValueError('Pushed APK inventory exceeds bound/contains duplicates')
    for index, candidate in enumerate(sorted(candidates)):
        path = canonical_path(candidate, '/data/local/tmp/')
        if len(path[len('/data/local/tmp/'):].split('/')) != 1 or not path.endswith('.apk'):
            raise ValueError('Only top-level pushed APK regular files supported')
        observed = hash_observation(checked(command(['toybox', 'sha256sum', path],
                                      'pushed-apk-sha256-%d' % index)), path)
        if observed == expected_sha256:
            return {'status': 'matching-pushed-apk-verified', 'install_decision': 'install-existing-pushed-apk',
                    'pushed_apk_path': path, 'sha256': observed, 'native_qualified': False,
                    'note': 'Transferred/staged bytes are not proof of installed package or completed session.'}
    return {'status': 'package-service-observed-no-matching-apk',
            'install_decision': 'transfer-and-install', 'native_qualified': False}
