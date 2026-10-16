# Free Android cloud runtime: actionable option

A headless **x86_64 Android image plus a separately built x86_64 APK** has a documented software-emulation path on this host. It remains untested. No KVM is available; that does not by itself make emulation impossible.

Current [official command-line docs](https://developer.android.com/studio/run/emulator-commandline?hl=en) say `-accel off` requires `ANDROID_I_WANT_MY_TCG=yes` and describe this mode as unsupported and very slow. `-no-window`, software graphics and emulated cameras are documented. Current [AOSP launcher source](https://android.googlesource.com/platform/external/qemu/+/refs/heads/emu-master-dev/android/emulator/main-emulator.cpp?format=TEXT), lines1050–1054, explicitly rejects ARM64 AVDs at API28+ on x86_64 hosts. This source branch is not an attestation of the selected release binary. Do not download an ARM64 Android35 image or assume the arm64-only APK installs on a default x86_64 guest. Google ARM translation was not investigated or assumed.

The official metadata selects these free packages:

| Package | Compressed bytes | Publisher SHA1 |
| --- | ---: | --- |
| Linux Emulator37.2.12 stable | 349,654,171 | `cd7362ea55dfb86a418958138dc396e74165dd01` |
| AOSP Android35 default x86_64 revision2 | 782,404,023 | `2d857d170c0d1b827149565da34b3383e5306f7f` |
| Linux platform-tools37.0.1 | 9,054,187 | `477254aa5f903c15cf51001717bdf347fb6b53e0` |

Total1,141,112,381B. Exact URLs, primary hashes and license IDs are in the adjacent JSON. Sources: [official SDK repository](https://dl.google.com/android/repository/repository2-3.xml), [official AOSP system-image repository](https://dl.google.com/android/repository/sys-img/android/sys-img2-3.xml), [graphics/acceleration docs](https://developer.android.com/studio/run/emulator-acceleration?hl=en). SDK terms grant royalty-free compatible Android app development; OSS components keep their separate licenses. No paid service is required. This does not relicense the SDK distribution as MIT/BSD.

## Storage and memory

The host has4CPU/16GiB, no `/dev/kvm` or `/dev/dri`, and no discovered emulator, adb or system images. Overlay had about3.95GB free; **existing `/tmp` is a separate9.47GB tmpfs with8.84GB free**. No mount or deletion is needed to use it. Tmpfs pages consume the same16GiB cgroup limit: current jobs were using12.9GB, so staging now is unsuitable.

After current jobs finish, keep at most1.2GB compressed archives on overlay only if at least1.8GB remains free. Inspect archive inventories before extraction; allow at most4GiB combined extracted packages in an isolated `/tmp` prefix and1GiB mutable AVD data/logs. Baseline memory at most6GiB leaves a conservative5GiB tmpfs+2GiB guest+1GiB emulator allowance+2GiB reserve. Recheck actual unpacked sizes/headroom and abort owned runtime before14GiB. No existing source, dataset or cache deletion is proposed. Exact unpacked sizes and runtime memory remain unknown.

## Next executable task

1. Produce a separate x86_64 APK from the same reviewed app, using existing NDK x86_64 tooling; inspect required JNI ABIs. Root's current arm64 build has not produced an APK and cannot serve as this artifact.
2. Acquire only the three pinned packages under a1.2GB total download cap; verify publisher SHA1 and record SHA256. Inspect actual emulator version, dependencies, image inventory and unpacked totals. Keep all writes under owned prefixes; create a minimal standard AVD configuration without acquiring extra SDK-manager tooling.
3. With all heavy jobs released, allow one600s headless boot and120s smoke, using `ANDROID_I_WANT_MY_TCG=yes emulator -avd WalkthuCloud35 -accel off -gpu software -no-window -no-audio -no-snapshot -no-boot-anim -cores 1 -memory 2048 -camera-back emulated -camera-front none -partition-size 1024`. Use isolated `ANDROID_SDK_ROOT`, `ANDROID_AVD_HOME` and `ANDROID_EMULATOR_HOME`; do not override global HOME.
4. Record actual boot/guest ABI/API/SystemWebView version, install the exact x86_64 APK, launch it, and check packaged asset start/stop, WebView handshake/Worker initialization, camera ACK and pause/close/restart. If normal auth blocks capture, use a test-only local synthetic walkthrough route; no owner credentials or customer plan. Missing APIs and software-timeout failures stay unknown/failed. Do not relax estimator gates to make emulation pass.

This can test native startup and source lifecycle, not phone throughput, physical calibration, walking direction, floor transitions or indoor accuracy. Android API35 alone does not prove the bundled WebView supports every required WASM feature; measure it after boot. No emulator/image/tool acquisition or execution occurred here: only1,557,121B of official metadata/source was retrieved under2MiB, with no heavy benchmark or kernel/container mutation.
