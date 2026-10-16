#!/usr/bin/env python3
"""Acquire the free UCI HAPT archive with a hard 90 MB compressed limit."""
import argparse
import hashlib
import json
from pathlib import Path
import urllib.request
import zipfile

URL = "https://archive.ics.uci.edu/static/public/341/smartphone+based+recognition+of+human+activities+and+postural+transitions.zip"
MAX_BYTES = 90_000_000


def acquire(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    destination = directory / "hapt.zip"
    if not destination.exists():
        partial = directory / "hapt.zip.partial"
        try:
            with urllib.request.urlopen(URL, timeout=60) as response, partial.open("wb") as output:
                if response.status != 200:
                    raise ValueError(f"unexpected HTTP status {response.status}")
                length = response.headers.get("Content-Length")
                if length is not None and int(length) > MAX_BYTES:
                    raise ValueError("declared compressed size exceeds cap")
                size = 0
                while True:
                    block = response.read(min(1_048_576, MAX_BYTES - size + 1))
                    if not block:
                        break
                    size += len(block)
                    if size > MAX_BYTES:
                        raise ValueError("compressed download exceeded 90 MB cap")
                    output.write(block)
                if length is not None and size != int(length):
                    raise ValueError("HTTP Content-Length mismatch")
            partial.replace(destination)
        except BaseException:
            partial.unlink(missing_ok=True)
            raise
    size = destination.stat().st_size
    if size > MAX_BYTES:
        raise ValueError("cached compressed archive exceeds cap")
    with destination.open("rb") as source:
        checksum = hashlib.file_digest(source, "sha256").hexdigest()
    with zipfile.ZipFile(destination) as archive:
        if sum(item.file_size for item in archive.infolist()) > 300_000_000:
            raise ValueError("uncompressed archive exceeds declared safety bound")
        bad = archive.testzip()
        if bad is not None:
            raise ValueError(f"ZIP CRC failed: {bad}")
        manifest = [{"path": item.filename, "bytes": item.file_size, "crc32": f"{item.CRC:08x}"}
                    for item in archive.infolist()]
        readme_bytes = archive.read("README.txt")
        readme = readme_bytes.decode("latin1")
        restriction = "Any commercial use is prohibited." in readme
    result = dict(url=URL, doi="10.24432/C54G7M", publisher_page_license="CC BY 4.0",
                  archive_notice="Any commercial use is prohibited." if restriction else None,
                  license_status="conflicting_commercial_use_terms" if restriction else "notice_review_required",
                  readme_sha256=hashlib.sha256(readme_bytes).hexdigest(),
                  bytes=size, sha256=checksum, zip_crc_verified=True,
                  publisher_checksum_verified=False, members=manifest)
    (directory / "acquisition.json").write_text(json.dumps(result, indent=2) + "\n")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, required=True)
    args = parser.parse_args()
    result = acquire(args.cache)
    print(json.dumps({key: value for key, value in result.items() if key != "members"}, indent=2))
