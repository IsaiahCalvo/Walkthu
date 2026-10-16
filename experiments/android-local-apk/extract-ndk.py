"""Extract one exact checked NDK into a new external prefix. Original code: MIT."""
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import signal
import stat
import time
import zipfile

ROOT = Path("/workspace/scratch/android-local-apk-delivery")
ARCHIVE_SHA256 = "33e16af1a6bbabe12cad54b2117085c07eab7e4fa67cdd831805f0e94fd826c1"
MEMBERS = 9277
UNPACKED_BYTES = 2053781127
CAP_S = 180


def main():
    started = time.monotonic()
    prefix = ROOT / "tools"
    target = prefix / "android-ndk-r27b"
    receipt = ROOT / "ndk-extraction.json"
    if any(p.is_symlink() for p in [ROOT, *ROOT.parents]):
        raise ValueError("No symlink output ancestors")
    if prefix.exists():
        raise ValueError("Fresh extraction prefix required; no automatic retry")
    if shutil.disk_usage(ROOT).free < UNPACKED_BYTES + 4 * 1024**3:
        raise ValueError("Four GiB reserve required after extraction")
    state = dict(status="pending", archive_sha256=ARCHIVE_SHA256, cap_s=CAP_S,
                 expected_members=MEMBERS, expected_unpacked_bytes=UNPACKED_BYTES,
                 extracted_bytes=0, existing_sdk_mutated=False, build_started=False)
    # A killed extraction leaves an explicit marker and partial tree, never a
    # fresh state that silently authorizes another attempt.
    with receipt.open("x") as output:
        json.dump(state, output)
        output.flush()
        os.fsync(output.fileno())

    def expired(_signum, _frame):
        raise TimeoutError("Inclusive extraction deadline")

    signal.signal(signal.SIGALRM, expired)
    signal.alarm(CAP_S)
    try:
        archive = ROOT / "android-ndk-r27b-linux.zip"
        with archive.open("rb") as source:
            digest = hashlib.file_digest(source, "sha256").hexdigest()
        if archive.is_symlink() or digest != ARCHIVE_SHA256:
            raise ValueError("Exact verified archive required")
        with zipfile.ZipFile(archive) as source:
            entries = source.infolist()
            if len(entries) != MEMBERS or sum(i.file_size for i in entries) != UNPACKED_BYTES:
                raise ValueError("Exact archive member inventory differs")
            names = set()
            links = []
            for item in entries:
                name = item.filename.rstrip("/")
                parts = name.split("/")
                kind = stat.S_IFMT(item.external_attr >> 16)
                if (name in names or "\\" in name or "\0" in name or
                        any(p in {"", ".", ".."} for p in parts) or
                        parts[0] != "android-ndk-r27b" or PurePosixPath(name).is_absolute() or
                        kind not in {0, stat.S_IFREG, stat.S_IFDIR, stat.S_IFLNK}):
                    raise ValueError("Unsafe/duplicate archive member")
                names.add(name)
                if kind == stat.S_IFLNK:
                    if item.file_size > 4096:
                        raise ValueError("Symlink text cap")
                    text = source.read(item).decode("utf-8")
                    if not text or "\\" in text or "\0" in text or Path(text).is_absolute():
                        raise ValueError("Unsafe symlink target")
                    location = prefix / name
                    if not (location.parent / text).resolve().is_relative_to(target):
                        raise ValueError("Symlink escapes NDK root")
                    links.append((location, text))
            prefix.mkdir(mode=0o700)
            for item in entries:
                destination = prefix / item.filename
                mode = item.external_attr >> 16
                if stat.S_IFMT(mode) == stat.S_IFLNK:
                    continue
                if item.is_dir():
                    destination.mkdir(parents=True, exist_ok=True)
                    continue
                destination.parent.mkdir(parents=True, exist_ok=True)
                written = 0
                with source.open(item) as input_file, destination.open("xb") as output:
                    while chunk := input_file.read(1024 * 1024):
                        written += len(chunk)
                        state["extracted_bytes"] += len(chunk)
                        if written > item.file_size or state["extracted_bytes"] > UNPACKED_BYTES:
                            raise ValueError("Extraction byte cap")
                        output.write(chunk)
                if written != item.file_size:
                    raise ValueError("Truncated archive member")
                destination.chmod(mode & 0o777 if mode & 0o777 else 0o644)
            # Regular parents are complete before any link is installed. Check
            # every final chain after installation, including link-to-link cases.
            for location, text in links:
                location.symlink_to(text)
            for location, _text in links:
                if not location.resolve(strict=True).is_relative_to(target):
                    raise ValueError("Final symlink chain escapes NDK root")
        properties = (target / "source.properties").read_text()
        if "Pkg.Revision = 27.1.12297006" not in properties:
            raise ValueError("Unexpected NDK revision")
        state.update(status="verified-extracted-not-built", symlinks_verified=len(links),
                     source_properties=properties, ndk_path=str(target))
    except Exception as error:
        state.update(status="failed", failure_type=type(error).__name__, failure=str(error))
    finally:
        signal.alarm(0)
        state["wall_s_before_receipt_write"] = time.monotonic() - started
        with receipt.open("w") as output:
            json.dump(state, output, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        print(json.dumps(state))
    return 0 if state["status"] == "verified-extracted-not-built" else 1


if __name__ == "__main__":
    raise SystemExit(main())
