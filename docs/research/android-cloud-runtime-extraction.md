# Android cloud runtime: extracted tools and image

All three pinned official archives are now safely extracted under `/tmp/walkthu-android-cloud-runtime/sdk`: **434 regular files, 2,703,224,655 bytes**. Every file body passed ZIP CRC verification and has a retained SHA-256. The image is Android 35 AOSP x86_64; the actual emulator reports **37.2.12.0 / build 16428233**, and adb reports **37.0.1-15733141**. Host linker checks for emulator, adb and the x86_64 QEMU binary all exited 0 with no missing libraries.

This establishes executable host tools and intact image files. No Android guest, adb daemon, APK, WebView or camera session was started. The current arm64-only APK cannot be assumed compatible with this x86_64 guest. The modern ARM64 AVD launcher restriction on this host remains as documented in the source investigation.

## Actual attempts and cleanup

The original extraction stage **failed**: 164.550171 seconds (post-receipt lower bound) against its 180-second task cap. Its emulator version command exited 0 but took 17.884795 seconds including helper cleanup, exceeding an unnecessarily small 10-second command cap. Body integrity was complete; original receipt and failure remain unchanged. A subsequent 14-second remaining-check wrapper timed out with exit 124 before publishing its final receipt. Its four logs exist, but final inner exits and the precise timeout phase remain unknown.

The explicitly authorized separate 120-second continuation ran only the four missing adb/linker commands using ordinary subprocess checks. All four exited 0 in 0.256077 seconds inside the Python task (tool-observed wall 0.976796 seconds). It repeated neither extraction nor emulator version. A final targeted process listing found no owned emulator/adb/QEMU/extraction processes.

Only the three compressed ZIP duplicates were removed after fresh SHA-256 and size checks against their recorded publisher-verified acquisition. That cleanup took 15.198516 seconds under its separate 30-second allowance and freed **1,141,112,381 bytes**. Extracted tools, image files, source caches and unrelated data remain intact. The JSON records each exact archive path, URL, size, digest and deletion result.

## Resource limits and next executable step

After duplicate removal, overlay free space was **3,574,181,888 bytes**. Cgroup memory was **14,401,511,424 / 17,179,869,184 bytes** while the parent’s native APK compilation continued. Its split included 2,212,761,600 bytes anonymous memory, 3,305,566,208 bytes shmem and 1,988,636,672 bytes kernel memory; file memory included reclaimable cache as well as shmem. These are concurrent system snapshots, not exclusive emulator requirements or a boot admission guarantee. No cache flush, kernel setting or global SDK configuration was changed.

**Boot remains held by the parent until native build headroom is available.** The next operation is a separately authorized bounded TCG boot of this x86_64 image using `ANDROID_I_WANT_MY_TCG=yes`, `-accel off`, a software GPU and no window/snapshots, with explicit guest and writable-image limits. Then measure actual boot and WebView capabilities, and use an intentional x86_64 APK build for app startup, offline assets and lifecycle tests. This synthetic cloud runtime cannot qualify physical camera accuracy, indoor position, walking direction or floor changes.

The accompanying JSON retains the full public-software file hash inventory, actual tool output, original failures, continuation and deletion receipts. SDK and bundled component notice terms remain as recorded in the acquisition report; this is not a legal closure certification. No binary or customer recording is committed.
