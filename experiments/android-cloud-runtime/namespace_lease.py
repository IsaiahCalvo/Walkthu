"""Owned namespace FD lease; no daemon, guest, or global mount is created here."""
import json
import os
from pathlib import Path
import subprocess
import time

KINDS = ('user', 'mnt', 'net')


def identity(pid='self'):
    return {kind: {'dev': s.st_dev, 'ino': s.st_ino}
            for kind in KINDS
            for s in [Path('/proc/%s/ns/%s' % (pid, kind)).stat()]}


class NamespaceLease:
    def __init__(self, owner, expected):
        if not isinstance(owner, subprocess.Popen) or owner.poll() is not None:
            raise ValueError('Actual live owned namespace process required')
        if set(expected) != set(KINDS):
            raise ValueError('Exact user/mount/network namespace identities required')
        self.fds = {}
        self.expected = expected
        try:
            for kind in KINDS:
                fd = os.open('/proc/%d/ns/%s' % (owner.pid, kind), os.O_RDONLY | os.O_CLOEXEC)
                self.fds[kind] = fd
                s = os.fstat(fd)
                if expected[kind] != {'dev': s.st_dev, 'ino': s.st_ino}:
                    raise ValueError('Namespace identity mismatch')
            if self.expected['mnt'] == identity()['mnt']:
                raise ValueError('Refusing a lease on the host mount namespace')
        except BaseException:
            self.close()
            raise

    def argv(self, command):
        if set(self.fds) != set(KINDS):
            raise ValueError('Namespace lease is closed or incomplete')
        for kind, fd in self.fds.items():
            s = os.fstat(fd)
            if self.expected[kind] != {'dev': s.st_dev, 'ino': s.st_ino}:
                raise ValueError('Leased FD identity changed')
        # unshare --map-root-user writes setgroups=deny. Re-entry must preserve
        # mapped credentials rather than ask nsenter to call the denied setgroups.
        return ['nsenter', '--preserve-credentials', *['--%s=/proc/self/fd/%d' %
                            ('mount' if k == 'mnt' else k, self.fds[k]) for k in KINDS],
                '--', *command]

    def pass_fds(self):
        return tuple(self.fds[k] for k in KINDS)

    def close(self):
        result = {'attempted': len(self.fds), 'closed': [], 'errors': []}
        for kind, fd in self.fds.items():
            try:
                os.close(fd)
                result['closed'].append({'kind': kind, 'fd': fd})
            except BaseException as failure:
                result['errors'].append({'kind': kind, 'fd': fd, 'type': type(failure).__name__,
                                         'message': str(failure)[:512]})
        self.fds.clear()
        return result


def write_handshake(path):
    path = Path(path)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(identity()) + '\n')
    temporary.replace(path)


def hold_failed_quarantine(lease, run_root, run_id, seconds, publish, guard=lambda: None):
    """Finite outer-owned inspection interval; never durable or restore-ready.

    The explicit file decision is infrastructure control in the owned run prefix,
    not an app/native-camera release API. No copy or emulator retry occurs here.
    """
    if type(seconds) not in (int, float) or not 0 < seconds <= 300:
        raise ValueError('Failure inspection interval must be in (0,300] seconds')
    root = Path(run_root)
    decision_path = root / 'namespace-discard-decision.json'
    expected = {'protocol': 'walkthu-namespace-discard-decision/v1', 'run_id': run_id,
                'owner_pid': os.getpid(), 'namespace_identity': lease.expected,
                'action': 'release-without-durable-quarantine'}
    deadline = time.monotonic() + seconds
    result = {'status': 'held-for-bounded-inspection', 'owner_pid': os.getpid(),
              'namespace_fds': dict(lease.fds), 'namespace_identity': lease.expected,
              'deadline_host_monotonic': deadline, 'maximum_seconds': seconds,
              'durable': False, 'restoration_ready': False,
              'expiry_effect': 'mount-local data becomes unavailable when all namespace references close'}
    publish(dict(result))
    while True:
        lease.argv([])  # Verify exact held FD identities without launching anything.
        guard()
        if decision_path.exists():
            if decision_path.is_symlink():
                result['decision_observation'] = 'rejected-symlink'
            else:
                with decision_path.open('rb') as source:
                    data = source.read(4097)
                try:
                    accepted = len(data) <= 4096 and json.loads(data) == expected
                except (ValueError, UnicodeError):
                    accepted = False
                if accepted:
                    result['status'] = 'explicit-discard-decision-observed'
                    publish(dict(result))
                    return result
                result['decision_observation'] = 'rejected-schema-or-owner-or-scope'
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            result['status'] = 'declared-inspection-interval-expired'
            publish(dict(result))
            return result
        time.sleep(min(.5, remaining))
