"""Read-only original TAR/member identity reconciliation; no extraction."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import tarfile
import time

from posthoc_runtime_contract import check_deadline, digest

QUERY_COUNT = 601
MAX_MEMBERS = 100000
MAX_INDEX_BYTES = 128 * 1024**2
MAX_IMAGE_BYTES = 2 * 1024**2


def archive_identity(path):
    value = Path(path).stat()
    if not Path(path).is_file() or Path(path).is_symlink():
        raise ValueError("Original archive is not a regular non-symlink file")
    return stat_identity(value)


def stat_identity(value):
    return {"device": value.st_dev, "inode": value.st_ino, "bytes": value.st_size,
            "mtime_ns": value.st_mtime_ns, "ctime_ns": value.st_ctime_ns}


def member_digest(stream, size, deadline):
    total = 0
    observed = hashlib.sha256()
    while block := stream.read(min(65536, size + 1 - total)):
        check_deadline(deadline)
        total += len(block)
        if total > size:
            raise ValueError("TAR member exceeded declared body size")
        observed.update(block)
    if total != size:
        raise ValueError("TAR selected member body is truncated")
    return observed.hexdigest()


def reconcile_members(archive_path, dataset, stage_root, staged, deadline, verified_archive_identity):
    """Hash only two original CSV bodies and the601 selected image bodies.

    The caller already verified the whole TAR checksum with the same filesystem
    identity. Unselected bodies are skipped by seek in uncompressed TAR mode;
    their metadata is enumerated only to detect duplicate selected names.
    """
    started = time.monotonic()
    check_deadline(deadline)
    dataset, stage_root = Path(dataset), Path(stage_root)
    manifest = stage_root / "source-images.json"
    if digest(manifest, deadline) != staged["source_images_manifest_sha256"]:
        raise ValueError("Selected image manifest changed")
    images = json.loads(manifest.read_text())
    if len(images) != QUERY_COUNT or len(staged["camera_source_targets_ns"]) != QUERY_COUNT:
        raise ValueError("Original601 image denominator changed")
    expected = {
        "mav0/cam0/data.csv": (staged["camera_index_sha256"], MAX_INDEX_BYTES, dataset / "mav0/cam0/data.csv"),
        "mav0/imu0/data.csv": (staged["source_imu_index_sha256"], MAX_INDEX_BYTES, dataset / "mav0/imu0/data.csv"),
    }
    for image, target in zip(images, staged["camera_source_targets_ns"]):
        name = image["filename"]
        if (not isinstance(name, str) or not name or len(name) > 128 or
                PurePosixPath(name).name != name or name in (".", "..") or "\\" in name or
                image["source_ns"] != target):
            raise ValueError("Selected original image identity is invalid")
        relative = "mav0/cam0/data/" + name
        source = dataset / relative
        if relative in expected or (stage_root / "images" / name).resolve() != source.resolve():
            raise ValueError("Duplicate or redirected staged image identity")
        expected[relative] = (image["sha256"], MAX_IMAGE_BYTES, source)
    if len(expected) != QUERY_COUNT + 2:
        raise ValueError("Selected original member set differs")
    selected = {dataset.name + "/" + name: values for name, values in expected.items()}
    seen = set()
    matched = []
    with Path(archive_path).open("rb") as body:
        if stat_identity(os.fstat(body.fileno())) != verified_archive_identity:
            raise ValueError("Original archive changed after its checksum verification")
        with tarfile.open(fileobj=body, mode="r:") as archive:
            while True:
                check_deadline(deadline)
                # TarFile.next normally probes the last skipped-body byte.
                # Align to the next header first so unselected bodies are
                # never read, including the original reference body.
                body.seek(archive.offset)
                entry = archive.next()
                if entry is None:
                    break
                path = PurePosixPath(entry.name)
                name = str(path)
                if (len(seen) >= MAX_MEMBERS or len(entry.name) > 1024 or path.is_absolute() or
                        ".." in path.parts or name in seen):
                    raise ValueError("Unsafe, duplicate or excessive TAR metadata")
                seen.add(name)
                if name not in selected:
                    continue
                expected_hash, limit, current_path = selected[name]
                if not entry.isreg() or not 0 <= entry.size <= limit or getattr(entry, "sparse", None):
                    raise ValueError("Selected TAR member is not a bounded regular body")
                if (not current_path.is_file() or current_path.is_symlink() or
                        current_path.stat().st_size != entry.size or digest(current_path, deadline) != expected_hash):
                    raise ValueError("Current consumed source differs from staged identity")
                with archive.extractfile(entry) as stream:
                    actual = member_digest(stream, entry.size, deadline)
                if actual != expected_hash:
                    raise ValueError("Consumed source does not match original TAR member")
                matched.append({"member": name, "bytes": entry.size, "sha256": actual})
        if stat_identity(os.fstat(body.fileno())) != verified_archive_identity:
            raise ValueError("Original archive changed during member reconciliation")
    if len(matched) != QUERY_COUNT + 2:
        raise ValueError("Original TAR lacks exactly the selected603 regular members")
    check_deadline(deadline)
    return {"status": "passed", "archive_filesystem_identity": verified_archive_identity,
            "metadata_members_enumerated": len(seen), "selected_csv_members": 2,
            "selected_image_members": QUERY_COUNT, "selected_member_bodies_hashed": len(matched),
            "unselected_bodies_opened": 0, "extraction_performed": False,
            "ground_truth_or_calibration_body_opened": False, "matched_members": matched,
            "wall_s": time.monotonic() - started}
