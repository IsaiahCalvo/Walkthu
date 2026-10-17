"""MIT. Exact one-APK instrumentation and raw retention in the owned guest.

Native/private JSON remains only in the command's external .log body. Receipts
contain hashes, lengths, counts and explicit failure states, never raw replies.
"""
import hashlib
import re
from native_smoke import COMPONENT, PACKAGE, parse

JOURNAL = 'files/native-smoke-private.jsonl'


def collect(command, device, package, publish, **kwargs):
    if package != PACKAGE or any(kwargs.values()):
        raise ValueError('one-exact-smoke-package-no-camera-lanes')
    import json
    import pathlib
    binding = json.loads(pathlib.Path(__file__).with_name('smoke-binding.json').read_bytes())
    publish({'status': 'running', 'qualification': 'public8-android-service-native-only', 'native_qualified': False})
    text = command(device + ['shell', 'am', 'instrument', '-w', '-r', COMPONENT], 'native-public8-instrumentation')
    result = parse(text, binding)
    publish(result)
    return result


def retain(command, device, package, expected_digest=None):
    """Called in the separate120s retention phase even after a parser/app failure."""
    if package != PACKAGE:
        raise ValueError('exact-smoke-retention-package-required')
    result = {'schema': 'walkthu-native-smoke-raw-retention/v1', 'status': 'failed-or-unknown',
              'external_log': 'native-private-journal.log', 'raw_contents_in_receipt': False,
              'expected_instrumentation_digest_available': expected_digest is not None,
              'new_disk_cleanup_eligible': False}
    try:
        observed = command(device + ['exec-out', 'run-as', PACKAGE, 'cat', JOURNAL],
                           'native-private-journal', allow_failure=True, raw_bytes=True, return_observation=True)
        data = observed['bytes']
        if observed['exit'] != 0 or not data:
            result.update(journal_read_exit=observed['exit'], observed_bytes=len(data))
            return result
        if len(data) > 8 * 1024 ** 2:
            raise ValueError('existing-eight-MiB-command-cap')
        host_digest = hashlib.sha256(data).hexdigest()
        guest = command(device + ['shell', 'run-as', PACKAGE, '/system/bin/toybox', 'sha256sum', JOURNAL],
                        'native-private-journal-guest-hash', allow_failure=True, return_observation=True)
        text = guest['text'].strip()
        # toybox SHA256 defaults to two spaces; allow its standard binary marker.
        match = re.fullmatch(r'([0-9a-f]{64})[ \t]+\*?([^\r\n]+)', text)
        if guest['exit'] != 0 or not match or match[1] != host_digest or match[2] != JOURNAL:
            result.update(host_sha256=host_digest, observed_bytes=len(data), guest_hash_verified=False)
            return result
        if expected_digest is not None and host_digest != expected_digest:
            result.update(host_sha256=host_digest, observed_bytes=len(data), guest_hash_verified=True,
                          instrumentation_digest_verified=False)
            return result
        result.update(status='saved-exact-private-journal', host_sha256=host_digest, observed_bytes=len(data),
                      guest_hash_verified=True, instrumentation_digest_verified=(expected_digest is not None),
                      new_disk_cleanup_eligible=True)
        return result
    except BaseException as error:
        # Keep raw text out of failure strings too. The exact command logs remain external.
        result['failure_class'] = type(error).__name__
        return result
