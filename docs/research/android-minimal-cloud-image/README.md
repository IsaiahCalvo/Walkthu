# AOSP ATD35 is a concrete smaller candidate, with drawing restrictions

The official **AOSP ATD35 x86_64 revision1** is a plausible next isolated guest for the existing offline Worker smoke. It has a source-backed WebView package and retains camera/IMU feature declarations. It is **not established to boot faster under TCG**, and no actual image contents, WebView APIs or emulator behavior were measured here. The current retained guest failure is unchanged.

Existing [runtime options](../android-cloud-runtime-options.md) already established that software TCG is possible but unsupported/slow, and recorded the standard AOSP35 image. The new finding is the ATD product closure rather than another emulator feasibility claim.

| Official stable API35 image | Compressed bytes | Publisher SHA1 |
| --- | ---: | --- |
| **AOSP ATD x86_64 r01** | **690,340,274** | `e150a7d402da4248f2901989dc856a9caf42a35d` |
| Standard AOSP x86_64 r02 | 782,404,023 | `2d857d170c0d1b827149565da34b3383e5306f7f` |
| Google APIs ATD x86_64 r01 | 813,411,228 | `e7fb65c5bc6c6fc81487be0834345b276d7b6951` |

Exact candidate URL: <https://dl.google.com/android/repository/sys-img/aosp_atd/x86_64-35_r01.zip>. The [official AOSP ATD repository](https://dl.google.com/android/repository/sys-img/aosp_atd/sys-img2-3.xml) declares API35, x86_64, stable channel, revision1 and minimum emulator30.9.2. Its SHA1 is a publisher identity check, not a modern signature or an observed download SHA256. No archive was acquired. Expanded size remains unknown. A future single-image transfer could be bounded to750MiB, with exact publisher bytes/SHA1 required before use; disk admission must await archive inventory. The complete package records and license identity are in [packages.json](packages.json).

AOSP ATD saves92,063,749 compressed bytes (about11.8%) against the standard AOSP image, not an order of magnitude. Google ATD adds services that the local camera/OSS Worker path does not require and is larger than standard AOSP. Older ATD31 is smaller (549,545,452B), but its shipped WebView and current module/runtime compatibility were not established; it is not the selected replacement. The official documentation's example still says ATD only supports API30; current repository metadata lists newer packages including35. Package metadata is the availability evidence.

## WebView is explicitly included

The pinned AOSP source tag is `android-15.0.0_r1`. The exact small source files are retained unchanged under [sources](sources), with request URLs and observed SHA256 values in [acquisition.json](acquisition.json).

1. [`sdk_slim_x86_64.mk`](https://android.googlesource.com/device/generic/goldfish/+/refs/tags/android-15.0.0_r1/64bitonly/product/sdk_slim_x86_64.mk) declares “Android ATD built for x86_64”, selects the ATD source-property template and inherits `slim_handheld.mk`.
2. [`slim_handheld.mk`](https://android.googlesource.com/device/generic/goldfish/+/refs/tags/android-15.0.0_r1/product/slim_handheld.mk) explicitly says “include webview” and inherits `media_product.mk`.
3. [`media_product.mk`](https://android.googlesource.com/platform/build/+/refs/tags/android-15.0.0_r1/target/product/media_product.mk) adds the actual `webview` product package.
4. [`chromium-webview/Android.bp`](https://android.googlesource.com/platform/external/chromium-webview/+/refs/tags/android-15.0.0_r1/Android.bp) imports `prebuilt/x86_64/webview.apk` and requires the WebView loader/platform-support libraries. Its [METADATA](https://android.googlesource.com/platform/external/chromium-webview/+/refs/tags/android-15.0.0_r1/METADATA) records Chromium124.0.6367.219. The platform's [provider XML](https://android.googlesource.com/platform/frameworks/base/+/refs/tags/android-15.0.0_r1/core/res/res/xml/config_webview_packages.xml) enables `com.android.webview` by default.

This establishes a real WebView build input, not just an SDK `android.webkit` API stub. It does **not** identify the exact prebuilt inside the published690MB archive or prove the required `Worker`, WebAssembly compilation/exception support and offline module execution in that guest. Those remain actual capability-handshake/Worker checks. The source version is not substituted for an observed WebView package version.

## Rendering and camera limits matter

The [official ATD docs](https://developer.android.com/studio/test/managed-devices?hl=en#gmd-atd) say ATD removes background apps/services and disables hardware rendering. They explicitly exclude screenshot tests dependent on hardware rendering. The source [slim/vendor.mk](https://android.googlesource.com/device/generic/goldfish/+/refs/tags/android-15.0.0_r1/slim/vendor.mk) sets `debug.hwui.drawing_enabled=0`. `slim_handheld.mk` uses FakeSystemApp and a slim system overlay instead of full SystemUI/Settings; FakeSystemApp's inspected build override is DocumentsUI, not WebView.

No conclusion that a hidden WebView cannot run JavaScript follows from drawing being disabled. Equally, source inclusion does not guarantee React Native accessibility, UiAutomator actions, camera preview or Worker scheduling works. Keep the image's defaults; do not restore drawing or loosen timing to manufacture a result. If the existing textual selftest/collector cannot progress, retain that failure.

The ATD [hardware declaration](https://android.googlesource.com/device/generic/goldfish/+/refs/tags/android-15.0.0_r1/slim/data/etc/slim_handheld_core_hardware.xml) still lists camera, accelerometer, gyroscope, compass and barometer. The docs' removed `Camera2` item denotes the camera application; it is not evidence that Camera2 API or the emulator HAL was removed. Feature declarations do not prove frame callbacks, sensor timestamps, K or camera↔IMU calibration. The independent native frame/IMU ACK check remains necessary; an authored Worker success must never become a captured-camera success.

## CPU compatibility is unchanged by choosing ATD

Official [Android x86_64 ABI docs](https://developer.android.com/ndk/guides/abis?hl=en#86-64) require the base ISA plus MMX, SSE through SSE4.2 and POPCNT; AVX is optional with runtime probing/fallbacks. The Android15 emu64x [BoardConfig](https://android.googlesource.com/device/generic/goldfish/+/refs/tags/android-15.0.0_r1/board/emu64x/BoardConfig.mk) uses `TARGET_ARCH_VARIANT := x86_64`. No inspected source establishes an API35-wide mandatory AVX2 requirement or that ATD removes an existing CPU requirement. Actual guest CPUID, binary instructions and the cause of the current boot stall were not investigated by executing anything here. A smaller image does not resolve instruction incompatibility by itself.

## Smallest useful next execution

After the existing new APK and retained-guest/watchdog attempt, root could separately admit **one** exact AOSP ATD35 image. Reuse the existing official emulator and matching x86_64 selftest APK in a fresh isolated AVD. First validate archive inventory and measured resource bounds, then use the existing bounded software-TCG/watchdog method without changing estimator limits or flags from this report.

Record actual guest API/ABI/CPU features and WebView version, then run the existing capability handshake and the separately labelled authored OriginalFlow four-frame init/process/dispose route. Require actual fulfilled calls, Worker/ABI disposal and owned cleanup. Camera acquisition and per-channel ACKs are a separate result. Missing WebView features, accessibility/drawing failure, boot timeout or zero candidates remain honest failures/unknowns. No phone speed, physical accuracy, walking or calibration claim follows.

This research retrieved only1,246,923B of successful primary response bodies under a4MiB metadata cap; HTTP failures and byte/hash records are retained. That is body accounting, not TLS wire measurement. No image/APK download, install, emulator launch, runtime/source import, test, compiler, parameter change or host mutation was performed. SDK distribution terms use `android-sdk-license`, text SHA256 `1f8729233617b193fd619213792ae16a41b95d2bbbf525dfe66998252ba68b16`; royalty-free development terms and separate OSS notices remain applicable. Startup and runtime performance are unmeasured.
