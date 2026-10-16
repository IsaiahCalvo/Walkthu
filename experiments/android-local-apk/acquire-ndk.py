"""Acquire the exact free Android toolchain required by installed React Native.

No extraction, SDK mutation, build, signing, installation or application upload.
Original Walkthu code: MIT.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import signal
import time
from urllib.request import urlopen

URL = "https://dl.google.com/android/repository/android-ndk-r27b-linux.zip"
SIZE = 663976775
SHA1 = "6fc476b2e57d7c01ac0c95817746b927035b9749"
ROOT = Path("/workspace/scratch/android-local-apk-delivery")
CAP_S = 180


def main():
    started = time.monotonic()
    ROOT.mkdir(exist_ok=True)
    if any(p.is_symlink() for p in [ROOT, *ROOT.parents]):
        raise ValueError("No symlink output ancestors")
    # Reserve room for a later, separately checked extraction/build. This stage
    # downloads only the archive, and never alters the API-check SDK/cache.
    if shutil.disk_usage(ROOT).free < 6 * 1024**3:
        raise ValueError("Six GiB free required before acquisition")
    target = ROOT / "android-ndk-r27b-linux.zip"
    receipt = ROOT / "ndk-acquisition.json"
    state = dict(status="pending", url=URL, expected_bytes=SIZE,
                 publisher_checksum_type="sha1", publisher_checksum=SHA1,
                 whole_cap_s=CAP_S, extraction_started=False,
                 sdk_mutated=False, application_built=False, received_bytes=0)
    sha1, sha256 = hashlib.sha1(), hashlib.sha256()

    def expired(_signum, _frame):
        raise TimeoutError("Whole acquisition deadline")

    signal.signal(signal.SIGALRM, expired)
    signal.alarm(CAP_S)
    try:
        # Exclusive output prevents accidentally replacing or trusting a partial
        # archive from an earlier attempt. No automatic retry/resume.
        with target.open("xb") as output, urlopen(URL, timeout=20) as response:
            if response.geturl() != URL or response.status != 200:
                raise ValueError("Exact official archive response required")
            length = response.headers.get("Content-Length")
            if length is not None and int(length) != SIZE:
                raise ValueError("Publisher archive size differs")
            while True:
                chunk = response.read(min(1024 * 1024, SIZE + 1 - state["received_bytes"]))
                if not chunk:
                    break
                state["received_bytes"] += len(chunk)
                if state["received_bytes"] > SIZE:
                    raise ValueError("Archive byte cap")
                output.write(chunk)
                sha1.update(chunk)
                sha256.update(chunk)
            output.flush()
            os.fsync(output.fileno())
        if state["received_bytes"] != SIZE or sha1.hexdigest() != SHA1:
            raise ValueError("Publisher archive identity differs")
        state.update(status="verified-acquired-not-extracted", sha256=sha256.hexdigest(),
                     publisher_checksum_verified=True)
    except Exception as error:
        state.update(status="failed", failure_type=type(error).__name__, failure=str(error))
    finally:
        signal.alarm(0)
        state["wall_s_before_receipt_write"] = time.monotonic() - started
        with receipt.open("x") as output:
            json.dump(state, output, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        print(json.dumps(state))
    return 0 if state["status"] == "verified-acquired-not-extracted" else 1


if __name__ == "__main__":
    raise SystemExit(main())
