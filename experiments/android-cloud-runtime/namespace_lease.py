"""Owned namespace FD lease; no daemon, guest, or global mount is created here."""
import json
import os
from pathlib import Path
import subprocess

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
        for fd in self.fds.values():
            os.close(fd)
        self.fds.clear()


def write_handshake(path):
    path = Path(path)
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(identity()) + '\n')
    temporary.replace(path)
