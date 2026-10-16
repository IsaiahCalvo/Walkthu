#!/usr/bin/env python3
"""Acquire only four pinned HARTH v1.2 subjects, within a combined 90 MB cap."""
import argparse
import hashlib
import json
from pathlib import Path
import urllib.request

REVISION = "4b4eefa27db111665c23c697005916703eac0a2c"
ROOT = f"https://raw.githubusercontent.com/ntnu-ai-lab/harth-ml-experiments/{REVISION}/harth"
FILES = {
    "S024": (16722098, "78e84b22da31cc4e124a79b72cddd43fa5d07b71"),
    "S025": (21695989, "89896115d4d72522bc580cabe82f1791f131eb8b"),
    "S026": (18844878, "fbcca0d6de481946c6f60b026765893a6fa6cb28"),
    "S027": (15873565, "e6a03dc61b9567ff1e87cc060ebe7ba93dade0a7"),
}
MAX_BYTES = 90_000_000


def verify(path, expected_size, expected_blob):
    actual_size = path.stat().st_size
    if actual_size != expected_size:
        raise ValueError(f"size mismatch: {path.name}")
    sha256 = hashlib.sha256()
    blob = hashlib.sha1(f"blob {actual_size}\0".encode())
    with path.open("rb") as source:
        while block := source.read(1_048_576):
            sha256.update(block)
            blob.update(block)
    if blob.hexdigest() != expected_blob:
        raise ValueError(f"pinned Git blob mismatch: {path.name}")
    return dict(bytes=actual_size, git_blob_sha1=blob.hexdigest(), sha256=sha256.hexdigest())


def acquire(cache):
    cache = Path(cache)
    cache.mkdir(parents=True, exist_ok=True)
    if sum(size for size, _ in FILES.values()) > MAX_BYTES:
        raise ValueError("declared subset exceeds combined cap")
    results = {}
    for subject, (size, blob) in FILES.items():
        path = cache / f"{subject}.csv"
        url = f"{ROOT}/{path.name}"
        if not path.exists():
            partial = path.with_suffix(".partial")
            try:
                with urllib.request.urlopen(url, timeout=60) as response, partial.open("wb") as target:
                    if response.status != 200:
                        raise ValueError(f"unexpected HTTP status {response.status}")
                    received = 0
                    while block := response.read(min(1_048_576, size - received + 1)):
                        received += len(block)
                        if received > size:
                            raise ValueError("download exceeds pinned file length")
                        target.write(block)
                verify(partial, size, blob)
                partial.replace(path)
            except BaseException:
                partial.unlink(missing_ok=True)
                raise
        results[subject] = dict(url=url, **verify(path, size, blob))
    result = dict(dataset="HARTH v1.2 four-subject pilot", revision=REVISION,
                  data_license="CC BY 4.0", license_source="https://archive.ics.uci.edu/dataset/779/harth",
                  code_license_separate=True, downloaded_subset_bytes=sum(item["bytes"] for item in results.values()),
                  files=results)
    (cache / "acquisition.json").write_text(json.dumps(result, indent=2) + "\n")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    print(json.dumps(acquire(args.cache), indent=2))
