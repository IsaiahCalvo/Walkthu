"""Anonymous bounded author-archive acquisition; all raw files stay in an external cache."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import urllib.request
from urllib.parse import urlparse

SOURCES = {
    "desk": {"directory": "rgbd_dataset_freiburg1_desk", "bytes": 344011403,
             "sha256": "e983d6830916e66dc4a46a71368046b149b283de87769690e7aa4e0b9483530c",
             "url": "https://cvg.cit.tum.de/rgbd/dataset/freiburg1/rgbd_dataset_freiburg1_desk.tgz"},
    "planar": {"directory": "rgbd_dataset_freiburg3_nostructure_texture_far", "bytes": 211008272,
               "sha256": "e4a921052d342fd52fac74509bb75f65149acbda3d31b25f36402041625fdba9",
               "url": "https://cvg.cit.tum.de/rgbd/dataset/freiburg3/rgbd_dataset_freiburg3_nostructure_texture_far.tgz"},
}
ARCHIVE_CAP = 400_000_000
COMBINED_CAP = 600_000_000
EXTRACT_CAP = 2 * 1024 ** 3
MEMBER_CAP = 20_000


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 ** 2), b""):
            digest.update(chunk)
    return digest.hexdigest()


def safe_extract(archive, destination, expected_root):
    """Reject links/devices/traversal and bound actual streamed output, not just tar headers."""
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=False)
    files = {}
    total = count = 0
    try:
        with tarfile.open(archive, "r|gz") as bundle:
            for member in bundle:
                count += 1
                name = PurePosixPath(member.name)
                if (count > MEMBER_CAP or name.is_absolute() or ".." in name.parts or
                        not name.parts or name.parts[0] != expected_root or "\\" in member.name or
                        not (member.isdir() or member.isfile())):
                    raise ValueError("Unsafe archive member")
                output = destination.joinpath(*name.parts)
                if member.isdir():
                    output.mkdir(parents=True, exist_ok=True)
                    continue
                if member.size < 0 or member.size > 64 * 1024 ** 2 or output.exists():
                    raise ValueError("Invalid/duplicate archive member")
                total += member.size
                if total > EXTRACT_CAP:
                    raise ValueError("Extraction byte budget exceeded")
                output.parent.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha256()
                written = 0
                source = bundle.extractfile(member)
                if source is None:
                    raise ValueError("Missing archive member data")
                with source, output.open("xb") as target:
                    for chunk in iter(lambda: source.read(1024 ** 2), b""):
                        written += len(chunk)
                        if written > member.size:
                            raise ValueError("Archive member length mismatch")
                        digest.update(chunk)
                        target.write(chunk)
                if written != member.size:
                    raise ValueError("Truncated archive member")
                files[str(name)] = {"bytes": written, "sha256": digest.hexdigest()}
        return {"files": files, "members": count, "uncompressed_bytes": total}
    except Exception:
        shutil.rmtree(destination)
        raise


def acquire(cache, sequence):
    cache = Path(cache).resolve()
    repo = Path(__file__).resolve().parents[2]
    if cache == repo or repo in cache.parents:
        raise ValueError("Raw dataset cache must be outside this Git checkout")
    cache.mkdir(parents=True, exist_ok=True)
    source = SOURCES[sequence]
    if sum(row["bytes"] for row in SOURCES.values()) > COMBINED_CAP:
        raise ValueError("Combined download declaration exceeds budget")
    archive = cache / f"{sequence}.tgz"
    manifest_path = cache / f"{sequence}-manifest.json"
    previous = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
    if not archive.exists():
        request = urllib.request.Request(source["url"], headers={"User-Agent": "Walkthu-free-rgbd-pilot/1"})
        partial = archive.with_suffix(".partial")
        try:
            with urllib.request.urlopen(request, timeout=30) as response, partial.open("wb") as target:
                resolved = urlparse(response.geturl())
                if resolved.scheme != "https" or resolved.hostname not in ("cvg.cit.tum.de", "webshare.cvg.cit.tum.de"):
                    raise ValueError("Unexpected download host")
                if int(response.headers.get("Content-Length", source["bytes"])) != source["bytes"]:
                    raise ValueError("Author archive size changed")
                received = 0
                for chunk in iter(lambda: response.read(1024 ** 2), b""):
                    received += len(chunk)
                    if received > min(source["bytes"], ARCHIVE_CAP):
                        raise ValueError("Archive download budget exceeded")
                    target.write(chunk)
            if received != source["bytes"]:
                raise ValueError("Truncated archive download")
            partial.replace(archive)
        finally:
            partial.unlink(missing_ok=True)
    if archive.stat().st_size != source["bytes"]:
        raise ValueError("Cached archive length mismatch")
    digest = sha256(archive)
    if digest != source["sha256"]:
        raise ValueError("Pinned observed archive checksum mismatch")
    if previous and previous["archive_sha256"] != digest:
        raise ValueError("Cached archive checksum mismatch")
    destination = cache / f"{sequence}-extracted"
    if destination.exists() and previous:
        for name, metadata in previous["extraction"]["files"].items():
            path = destination / name
            if not path.is_file() or path.stat().st_size != metadata["bytes"] or sha256(path) != metadata["sha256"]:
                raise ValueError("Extracted member checksum mismatch")
        return previous
    if destination.exists():
        raise ValueError("Unverified extraction already exists")
    extraction = safe_extract(archive, destination, source["directory"])
    metadata = {"sequence": sequence, "source": source, "archive_sha256": digest,
                "checksum_basis": "observed-anonymous-author-download-not-publisher-signed",
                "extraction": extraction}
    manifest_path.write_text(json.dumps(metadata, indent=2) + "\n")
    return metadata


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache", required=True)
    parser.add_argument("--sequence", choices=tuple(SOURCES), required=True)
    args = parser.parse_args()
    result = acquire(args.cache, args.sequence)
    print(json.dumps({key: value for key, value in result.items() if key != "extraction"}, indent=2))
    print(json.dumps({key: value for key, value in result["extraction"].items() if key != "files"}))
