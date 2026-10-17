# SPDX-License-Identifier: MIT
"""Strict existing-file evidence only. No model, estimator or capture authority."""
import hashlib
from pathlib import Path

def digest(path):
    value = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for body in iter(lambda: stream.read(65536), b''):
            value.update(body)
    return value.hexdigest()

def pinned(path, declaration):
    source = Path(path)
    if str(source.resolve()) != declaration['realpath'] or source.stat().st_size != declaration['bytes'] or digest(source) != declaration['sha256']:
        raise ValueError('independent-evidence-byte-identity')
