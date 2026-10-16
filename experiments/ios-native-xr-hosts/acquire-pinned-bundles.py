#!/usr/bin/env python3
"""Download only two public, licensed text sources to an external cache (<=460 KiB)."""
import argparse
import hashlib
import pathlib
import urllib.request

PINS = (
    ('hello-polyfill.js', 'https://raw.githubusercontent.com/wem-technology/ios-webxr/f97636fee3698e5ed2958866e9e65a904ac41b07/WebXRKit/Sources/WebXRKit/Resources/webxr-polyfill.js', 'ef84b13b8c8245732668a89d0cff5014874b9a9baba1afcfc6eef243afde50c4'),
    ('iq3-webxr.js', 'https://raw.githubusercontent.com/iq3connectdev/iQ3ConnectXRViewer/aa7421d9a13d8620afb7861c1365f45bbae534dc/XRViewer/Resources/webxr.js', '07aa6706fd597c91147fefd3e77676943563dc320536ee1536a75d00050e35ac'),
)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('external_cache', type=pathlib.Path)
args = parser.parse_args()
cache = args.external_cache.resolve()
repo = pathlib.Path(__file__).resolve().parents[2]
if cache == repo or repo in cache.parents:
    parser.error('Source cache must be outside this Git worktree')
cache.mkdir(parents=True, exist_ok=True)
for name, url, expected in PINS:
    target = cache / name
    if target.exists():
        body = target.read_bytes()
    else:
        with urllib.request.urlopen(url, timeout=25) as response:
            body = response.read(230 * 1024 + 1)
    if len(body) > 230 * 1024:
        raise ValueError(f'{name}: exceeds source bound')
    if hashlib.sha256(body).hexdigest() != expected:
        raise ValueError(f'{name}: source hash mismatch')
    target.write_bytes(body)
    print(f'{name}: pinned source verified, {len(body)} bytes')
