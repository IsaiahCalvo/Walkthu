"""One-shot public AAR acquisition only; never loads Android/ARCore or compiles."""
import argparse
import hashlib
import io
import json
import pathlib
import re
import stat
import time
import urllib.request
import zipfile

URL = "https://dl.google.com/dl/android/maven2/com/google/ar/core/1.57.0/core-1.57.0.aar"
BODY_CAP = 5_000_000


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--external", required=True)
    args = parser.parse_args()
    target = pathlib.Path(args.external).resolve()
    # Fixed external ownership, no arbitrary in-repository binary writes.
    if target != pathlib.Path("/workspace/scratch/arcore-pose-api-check/artifact"):
        raise ValueError("exact isolated external artifact directory required")
    target.mkdir(parents=True, exist_ok=False)
    started = time.monotonic()
    result = {"schema": "arcore-public-artifact-acquisition-v1", "state": "pending",
              "body_cap_bytes": BODY_CAP, "consumed_body_bytes": 0, "requests": [],
              "sdk_executed": False, "compiled": False, "license": {
                  "name": "ARCore Additional Terms of Service (not Apache/MIT)",
                  "url": "https://developers.google.com/ar/develop/terms",
                  "release_notice_sha256": "b67f54fb536b298fee009ff59d26e344e4e720640e9e5666c1f9da5ed7c261cd",
                  "pom_sha256": "da45fc8e8fa2604c1d067ef5c9340951910e85f2f48cf4f16f8164691bdcddab"}}
    receipt = target / "receipt.json"

    def save():
        receipt.write_text(json.dumps(result, indent=2) + "\n")

    def fetch(url, cap):
        row = {"url": url, "state": "pending", "bytes": 0}
        result["requests"].append(row)
        save()
        with urllib.request.urlopen(url, timeout=20) as response:
            if response.geturl() != url:
                raise ValueError("unexpected artifact redirect")
            length = int(response.headers.get("Content-Length", "-1"))
            available = min(cap, BODY_CAP - result["consumed_body_bytes"])
            if length < 0 or length > available:
                raise ValueError("missing/excessive Content-Length; no oversized transfer")
            chunks = []
            while row["bytes"] < length:
                if time.monotonic() - started >= 55:
                    raise TimeoutError("acquisition deadline")
                chunk = response.read(min(65536, length - row["bytes"]))
                if not chunk:
                    raise ValueError("truncated official response")
                chunks.append(chunk)
                row["bytes"] += len(chunk)
                result["consumed_body_bytes"] += len(chunk)
            data = b"".join(chunks)
            row.update(state="complete", sha256=hashlib.sha256(data).hexdigest(), status=response.status)
            save()
            return data

    save()
    try:
        digest = fetch(URL + ".sha1", 1024)
        expected = digest.decode("ascii").strip()
        if not re.fullmatch(r"[0-9a-fA-F]{40}", expected):
            raise ValueError("invalid publisher SHA1 syntax")
        (target / "publisher.sha1").write_bytes(digest)
        data = fetch(URL, BODY_CAP - len(digest))
        (target / "core-1.57.0.aar").write_bytes(data)
        if hashlib.sha1(data).hexdigest().lower() != expected.lower():
            raise ValueError("publisher SHA1 mismatch; failed bytes retained")
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            members = archive.infolist()
            if len(members) > 256 or sum(x.file_size for x in members) > 64 * 1024 * 1024:
                raise ValueError("archive declaration cap exceeded")
            for member in members:
                path = pathlib.PurePosixPath(member.filename)
                if path.is_absolute() or ".." in path.parts or "\\" in member.filename or stat.S_ISLNK(member.external_attr >> 16):
                    raise ValueError("unsafe archive member")
            result["archive"] = {"sha256": hashlib.sha256(data).hexdigest(), "bytes": len(data),
                                 "publisher_sha1": expected.lower(), "member_count": len(members),
                                 "declared_uncompressed_bytes": sum(x.file_size for x in members),
                                 "members": [{"name": x.filename, "bytes": x.file_size} for x in members],
                                 "extracted": False}
        result["state"] = "complete"
    except Exception as error:
        result.update(state="failed", error_type=type(error).__name__, error=str(error))
    result["elapsed_lower_bound_s"] = time.monotonic() - started
    result["within_60s_at_observation"] = result["elapsed_lower_bound_s"] <= 60
    save()
    elapsed = time.monotonic() - started
    passed = result["state"] == "complete" and elapsed <= 60
    print(json.dumps({"state": result["state"], "body_bytes": result["consumed_body_bytes"],
                      "post_write_elapsed_lower_bound_s": elapsed, "within_60s": elapsed <= 60,
                      "archive_sha256": result.get("archive", {}).get("sha256"), "passed": passed}))
    return 0 if passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
