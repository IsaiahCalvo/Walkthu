"""MIT. Retain BOTH independent raw journals plus bounded logcat, even on failure.

Only hashes/counts/status enter receipts. Exact bytes remain external command logs.
No result here is an Android runtime qualification or permission to remove disks.
"""
import hashlib
import re

PACKAGE = 'org.walkthu.basalt.dualsmoke'
JOURNALS = {
    'abi1': ('files/native-smoke-private.jsonl', 'dual-abi1-private-journal'),
    'direct_v2': ('files/native-v2-direct-private.jsonl', 'dual-direct-v2-private-journal'),
}


def retain(command, device, package, scopes=None):
    if package != PACKAGE:
        raise ValueError('exact-dual-package-retention-only')
    scopes = scopes if isinstance(scopes, dict) else {}
    result = {'schema': 'walkthu-dual-smoke-raw-retention/v1', 'status': 'failed-or-unknown',
              'journals': {}, 'raw_contents_in_receipt': False, 'new_disk_cleanup_eligible': False}
    for lane, (journal, label) in JOURNALS.items():
        expected = scopes.get(lane, {}).get('private_journal_sha256')
        saved = {'status': 'failed-or-unknown', 'external_log': label + '.log',
                 'expected_instrumentation_digest_available': expected is not None}
        result['journals'][lane] = saved
        try:
            observed = command(device + ['exec-out', 'run-as', PACKAGE, 'cat', journal], label,
                allow_failure=True, raw_bytes=True, return_observation=True)
            data = observed['bytes']
            saved.update(read_exit=observed['exit'], observed_bytes=len(data), host_sha256=hashlib.sha256(data).hexdigest())
            if observed['exit'] != 0 or not 0 < len(data) <= 8 * 1024 ** 2:
                continue
            guest = command(device + ['shell', 'run-as', PACKAGE, '/system/bin/toybox', 'sha256sum', journal],
                label + '-guest-hash', allow_failure=True, return_observation=True)
            match = re.fullmatch(r'([0-9a-f]{64})[ \t]+\*?([^\r\n]+)', guest['text'].strip())
            saved['guest_hash_verified'] = bool(guest['exit'] == 0 and match and match[1] == saved['host_sha256'] and match[2] == journal)
            saved['instrumentation_digest_verified'] = expected is not None and expected == saved['host_sha256']
            if not saved['guest_hash_verified'] or expected is not None and not saved['instrumentation_digest_verified']:
                continue
            saved['status'] = 'saved-exact-private-journal'
        except BaseException as error:
            saved['failure_class'] = type(error).__name__
    # This independent attempt always follows both journal attempts, including
    # denied/missing/partial first-lane extraction. One unchanged120s phase caps
    # all commands; the callback never starts a fresh phase or adb server.
    try:
        observed = command(device + ['logcat', '-d', '-t', '1500', '-v', 'threadtime'],
            'dual-private-logcat', allow_failure=True, timeout_seconds=30, raw_bytes=True, return_observation=True)
        body = observed['bytes']
        good = observed['exit'] == 0 and 0 < len(body) <= 8 * 1024 ** 2
        result['logcat'] = {'status': 'saved-exact-bounded-logcat' if good else 'failed-or-unknown',
                            'external_log': 'dual-private-logcat.log', 'exit': observed['exit'],
                            'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest()}
    except BaseException as error:
        result['logcat'] = {'status': 'failed-or-unknown', 'failure_class': type(error).__name__,
                            'external_log': 'dual-private-logcat.log'}
    complete = (set(result['journals']) == set(JOURNALS)
                and all(j['status'] == 'saved-exact-private-journal' for j in result['journals'].values())
                and result['logcat']['status'] == 'saved-exact-bounded-logcat')
    result.update(status='saved-exact-dual-private-journals' if complete else 'failed-or-unknown',
                  new_disk_cleanup_eligible=complete)
    return result
