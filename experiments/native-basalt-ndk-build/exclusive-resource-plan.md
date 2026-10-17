# Exclusive NDK resource variant

Historical source plan4861adce… remains unchanged and UNRUN. This separately frozen variant requires an exclusive CPU0 NDK compiler lease: own4GiB engineering forecast plus root256MiB metadata, no other numerical/compiler job. Fresh15GiB/OOM0/disk admission is mandatory. Source/tool/header/math flags,22TUs/14math,11exports and1800whole/1740work/20cleanup/40post limits are unchanged.

The child builder and inspector are byte-identical copies of1caaf627. The supervisor differs only in one output-location statement: it uses a new UUID below `/workspace/scratch/native-basalt-ndk-build-external`, refuses symlink ancestors and places compiler temporaries in that same workspace output. There is no `/tmp` fallback. Aggregate output remains capped192MiB, workspace reserve128MiB and protected `/tmp` reserve512MiB. A disk failure staysfailed; no reserve is borrowed implicitly. Full reverse source-byte proof is in `exclusive-resource-variant.json`.

Exact prospective plan SHA256 `685c8cc109f3dab5521ed047d29a92c4c0703d7b76f101f18afd0fcc673f76dc`:

```
timeout --kill-after=10s 1820s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-basalt-native-quality/experiments/native-basalt-ndk-build/exclusive/run.py 685c8cc109f3dab5521ed047d29a92c4c0703d7b76f101f18afd0fcc673f76dc
```

NOT EXECUTED. Mobile/mailbox/long320 work has priority; root must release the exclusive lease after those jobs terminate and fresh resource admission fits.

## Actual cached APK runtime boundary

Metadata-only read of the retained41ee7459… APK central directory found exactly one x86_64 libc++_shared member,1,252,080 bytes. The existing saved NDK source pin is1,617,608 bytes/SHA220f0480…. Different sizes prove these raw stored byte images are not identical. We did not read/extract the member body or rehash the full APK, and do not report a member SHA. The inherited APK receipt and inspection metadata are pinned by the new safe metadata record.

This is not proof of ABI incompatibility: stripping may account for a difference, but that transformation and compatibility are unproven. A new.so hash cannot attest the loaded C++ runtime. Before APK qualification, choose one explicit runtime across RN/Expo/newJNI, establish any stripping/source relationship, assess affected dependency ABI compatibility and bind actual packaged/extracted runtime SHA. Do not silently rely on pickFirst or override the existing RN runtime. No APK/package/service change is made here. Retain the entire redistributable dependency-notice/source closure, including NDK/libc++ and Eigen obligations; an MIT module notice alone is insufficient.
