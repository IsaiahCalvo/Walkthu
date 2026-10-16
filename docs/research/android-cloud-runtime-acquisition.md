# Android runtime archives acquired; nothing extracted

Actual acquisition **passed** in92.934516s/600s: exactly1,141,112,381B/1.2GB, all three publisher SHA1/byte counts matched, SHA256 recorded. No subprocesses, emulator/image extraction, binary execution, boot, apt/container/kernel mutation or paid service. Archives and exact receipt remain under `/workspace/scratch/android-cloud-runtime`; no binaries are in Git.

| Official archive | ZIP bytes | Uncompressed inventory bytes | Observed SHA256 |
| --- | ---: | ---: | --- |
| `platform-tools_r37.0.1-linux.zip` | 9,054,187 | 22,198,160 | `d230f13842f60f782a8645f9c813f8f845bf36089ea7289f28c48f17979313f1` |
| `emulator-linux_x64-16428233.zip` | 349,654,171 | 903,291,301 | `b08fc43d8608d2955f607f1b287beb525041e730086bdca3af152accac3af9c1` |
| `x86_64-35_r02.zip` | 782,404,023 | 1,777,735,194 | `6dd7de33e63ef105cf2fabea6badda1dbe7665c96d8908e5f6e1407e63ff4556` |

[Official SDK repository](https://dl.google.com/android/repository/repository2-3.xml) and [AOSP image repository](https://dl.google.com/android/repository/sys-img/android/sys-img2-3.xml) provide exact URLs/publisher checksums/license IDs; these are retained in the adjacent JSON. ZIP source.properties confirm emulator37.2.12/build16428233, platform-tools37.0.1 and AOSP35/x86_64/revision2. The emulator ZIP contains both x86_64 and aarch64 QEMU backends; this does not prove modern ARM64 images bypass the documented launcher restriction. The intentional route remains an x86_64 image plus matching APK.

Combined uncompressed inventory is2,703,224,655B (~2.52GiB), below the earlier4GiB cap. Inspected archives contain487 entries, zero symlinks, zero encrypted entries, and zero unsafe/duplicate/special paths. Future extraction must use a fresh isolated prefix, reject unsafe paths/parent links, preserve executable bits/notices, bound actual decoded bytes, and validate CRC during reads. No full image-body decompression/CRC pass occurred here. Root CPU release is still required before extraction/boot.

Overlay free space changed from3,943,944,192B to2,796,716,032B. Future extraction can use the separate `/tmp` tmpfs, with the1GiB mutable-AVD allowance kept separate. **Memory.current is not mandatory RSS:** after acquisition it was9.55GB, comprising about296MB anon,601MB shmem and1.965GB kernel (1.932GB slab_reclaimable), with7.288GB file accounting including shmem. Recent downloads still had1.131GB dirty file pages at that snapshot. Reassess clean/dirty cache and actual working-set/headroom; the earlier blanket6GiB current-memory ceiling is overly conservative and is not a required natural drop. Tmpfs/guest memory still count toward the16GiB limit. No cache flush or kernel change was performed.

Publisher license ID is `android-sdk-license`; the emulator's own LICENSE says Apache2. Its included NOTICE.csv lists64 component rows including GPL/LGPL/BSD/MIT and other labels, so the full tool closure is not described as permissive. Bounded notice/source-property reads and hashes are recorded. Larger platform-tools/system-image notices were inventoried but not read under the per-text cap; preserve them on extraction. Tools remain local and are not added to the app bundle.

The next executable work is bounded extraction after root release, actual version/dependency/TCG inspection, then an explicitly authorized boot/smoke with a matching x86_64 APK. Current docs require `ANDROID_I_WANT_MY_TCG=yes` with `-accel off`; software mode remains unsupported/slow. No native startup, WebView compatibility, physical calibration or indoor accuracy has been established by acquiring archives.
