"""One bounded untouched-sequence acquisition, no image/trajectory inspection."""
import argparse
import json
from pathlib import Path
import urllib.request
from urllib.parse import urlparse
from baseline import acquisition

URL = "https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_xyz.tgz"
SIZE = 448204271
ROOT = "rgbd_dataset_freiburg1_xyz"


def acquire(cache):
    cache = Path(cache).resolve()
    repository = Path(__file__).resolve().parents[2]
    if cache == repository or repository in cache.parents:
        raise ValueError("Raw cache must stay outside Git")
    cache.mkdir(parents=True, exist_ok=True)
    archive, manifest = cache / "xyz.tgz", cache / "xyz-manifest.json"
    old = json.loads(manifest.read_text()) if manifest.exists() else None
    if not archive.exists():
        partial = cache / "xyz.partial"
        try:
            with urllib.request.urlopen(URL, timeout=30) as response, partial.open("wb") as output:
                target = urlparse(response.geturl())
                if target.scheme != "https" or target.hostname not in ("cvg.cit.tum.de", "webshare.cvg.cit.tum.de"):
                    raise ValueError("Unexpected author download host")
                if int(response.headers.get("Content-Length", SIZE)) != SIZE:
                    raise ValueError("Author archive size changed")
                total = 0
                for chunk in iter(lambda: response.read(1024**2), b""):
                    total += len(chunk)
                    if total > min(SIZE, 500_000_000):
                        raise ValueError("Download cap exceeded")
                    output.write(chunk)
            if total != SIZE:
                raise ValueError("Incomplete download")
            partial.replace(archive)
        finally:
            partial.unlink(missing_ok=True)
    digest = acquisition.sha256(archive)
    if archive.stat().st_size != SIZE or (old and old["archive_sha256"] != digest):
        raise ValueError("Archive integrity changed")
    destination = cache / "xyz-extracted"
    if old and destination.exists():
        for name, metadata in old["extraction"]["files"].items():
            path = destination / name
            if path.stat().st_size != metadata["bytes"] or acquisition.sha256(path) != metadata["sha256"]:
                raise ValueError("Extracted file changed")
        return old
    result = {"url": URL, "directory": ROOT, "bytes": SIZE, "archive_sha256": digest,
              "checksum_basis": "observed-author-download-not-publisher-signed",
              "extraction": acquisition.safe_extract(archive, destination, ROOT)}
    manifest.write_text(json.dumps(result, indent=2) + "\n")
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(); parser.add_argument("--cache", required=True)
    result = acquire(parser.parse_args().cache)
    print(json.dumps({key: value for key, value in result.items() if key != "extraction"}, indent=2))
    print(json.dumps({key: value for key, value in result["extraction"].items() if key != "files"}))
