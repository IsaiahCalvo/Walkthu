# Stopped-state reuse implementation and offline checks

`reuse_avd.py` now verifies the immutable quarantine manifest, enumerates the complete copied tree without following links, replays every regular-file hash/size, and checks the three relative QCOW2 backing pairs together. Dirty/incompatible flags, truncated headers, unexpected deeper/external backings, missing key/cache peers, virtual-size differences, extra files and source changes fail closed. It can create a fresh sparse **six-disk copy** without copying stale locks, generated launch paths or old configuration. The forensic source is never opened for writing. A failed copy remains explicitly partial.

Sixteen authored metadata/file controls passed, including a real small sparse copy; these are not Android fixtures. The actual 22 preserved files (761,495,303 logical bytes) also passed a complete hash replay in 7.820225 seconds. The combined controls/audit took 8.434527 seconds, with unchanged helper/test source hashes. Separately, eight actual `qemu-img info/check` commands from the pinned SDK completed in 0.408115 seconds: all exited zero, the four QCOW2 checks reported zero check errors and all dirty flags were false. No repair flag was used. Subsequent original-body hashes matched the quarantine hashes. The runtime APK still hashes to `5a05e2577293762ad20c29349f2fc0ed980b9cf71779288f2ef3507108f5b02b`.

The actual userdata base is itself QCOW2: 6 GiB virtual size, approximately 6.36 MB file length. Its approximately 665 MB top disk references that base by a relative basename. The key/cache top disks also reference their matching relative peers. Consequently the complete pairs can be relocated together without rebasing or altering their content. QCOW2 allocation-table checks do not prove guest filesystem consistency, Android restart, package-manager readiness or app execution. `restoration_ready` remains false throughout this utility.

The cached primary emulator source retains an existing key image and makes `firstTimeSetup` conditional on wiping or an absent userdata path. Its 1.2× partition-space check runs during initial creation; its resize branch applies to ext4 base images. This suggests a host-backed existing-pair restart can avoid another anonymous 8 GiB mount, but correspondence between this source branch and the installed emulator remains unknown until the actual restart. No free-space check is patched or falsified.

Actual clone-only storage admission requires 1,201,246,208 free bytes: 660,180,992 allocated disk bytes, 4 MiB metadata allowance and a 512 MiB parent reserve. The measured approximately 946 MB free did not satisfy it, so **no large clone was attempted**. This is only copy admission. A subsequent guest needs a separately stated write allowance; adding 256 MiB would require at least 1,469,681,664 initial free bytes. Neither hardlinks to writable disk images nor discarding the original quarantine is permitted by this helper.

The earlier adb log proves the APK transfer completed in 31.350 seconds; it does not explain installation delay. Existing kernel-console records show `installd` starting and an ART lazy service starting twice with one normal exit status 0. They establish neither an ART crash nor package-manager readiness. The next bounded runtime must check the actual package service/shell before installation and collect a finite install-stage diagnostic if it stalls. No alternate install/compiler flags are justified by these logs alone.

The executable copy step, after storage admission, is:

```sh
python experiments/android-cloud-runtime/reuse_avd.py \
  --quarantine "$OWNED_QUARANTINE" \
  --expected-manifest-sha256 86fd3e572b74a4269ebb3549882fa201461f5100f60c232452a2d6149139f821 \
  --clone-to "$FRESH_OWNED_AVD_DIRECTORY" \
  --output "$FRESH_EXTERNAL_RECEIPT" --seconds 120
```

It neither boots an emulator nor launches an app. No large clone or restarted guest has run. The original failed install, all five unexecuted self-test lanes, the older lost warm state and physical qualification unknowns remain unchanged.

Primary source reference: [Android emulator main.cpp](https://android.googlesource.com/platform/external/qemu/+/refs/heads/emu-master-dev/android-qemu2-glue/main.cpp), saved-body hash and relevant lines recorded in `results/stopped-state-reuse/summary.json`. Raw disk/key files, per-file hashes and paths remain external; committed evidence contains only aggregate inspection and authored-control results.
