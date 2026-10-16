# ARCore cloud route: a real free emulator backend, not an admitted current guest

There is an official software-scene ARCore route with no phone, paid cloud API,
API key or Google-account step in its documented sideload setup. It is **not the
configuration of the retained AOSP35 guest**. Google's current emulator guide
specifies a **Google APIs** x86/x86_64 image at API27+ and **Camera Back =
VirtualScene**. The cached image is `system-images;android-35;default;x86_64` and
the owned runner requests `-camera-back emulated`. Neither Android35 nor a camera
callback establishes the documented ARCore environment. No current guest
argument, property, image, APK, install or runtime state was changed or queried.

This is a concrete mismatch with the documented route, **not proof that an
exploratory AOSP sideload could never work**. The service manifest does not name a
required GMS shared library. A sideload compatibility experiment remains a future
experiment, rather than an inferred supported device or an excuse to force
`SUPPORTED_INSTALLED`.

## Exact service artifact and dependencies from metadata

The official GitHub release **1.57.0**, published2026-10-16, provides the emulator
APK matching the existing client version:

* [Google_Play_Services_for_AR_1.57.0_x86_for_emulator.apk](https://github.com/google-ar/arcore-android-sdk/releases/download/1.57.0/Google_Play_Services_for_AR_1.57.0_x86_for_emulator.apk)
* Publisher size **98,799,255B**, published SHA256
  `92741f6f873c232a07173b50adeee6b1c2f5a048bc071c80cf741b0cde0f73c4`.
* Strict HTTP206 ranges totaling **70,183B** obtained only the ZIP directory and
  compressed Android manifest. No full APK, library, DEX or image was acquired.
  The full published digest/signature has **not** been verified against a full
  download. Exact requests, ranges, hashes and the initial wrong `v1.57.0` tag404
  are preserved in [acquisition.json](acquisition.json).
* The actual directory has876 entries,167,025,709 decoded entry bytes, and both
  **x86 and x86_64** libraries. Each ABI has2 members,54,331,592B and48,980,376B
  respectively. The `_x86_` filename therefore does not mean a32-bit-only service.
  These are decoded ZIP totals, not installed allocation, AVD growth or RSS.
* The manifest is24,768B, SHA256
  `37dd8c9c81ebc9ef9cd1475bf3a47fcd1757e48740c81911b536f253e66f443a`,
  verified against the directory's CRC32. Its actual package is`com.google.ar.core`,
  version`1.57.262640093`, minSdk24, targetSdk37, with required
  `android.hardware.camera.ar`. API35 satisfies the declared minimum; this does
  not prove service/device compatibility or guest feature availability.
* Requested permissions include INTERNET, ACCESS_NETWORK_STATE and
  `com.google.android.providers.gsf.permission.READ_GSERVICES`. There is GMS
  version/Phenotype metadata, including an unresolved resource reference. The
  declared shared/native libraries (`android.ext.adservices`, two EdgeTPU
  libraries) are optional. No `uses-split` or required GMS shared library appears.
  None of this proves a separate GMS runtime is unnecessary, that every requested
  permission is used by basic tracking, or that an account is required.

[service-manifest.json](service-manifest.json) and
[service-zip-inventory.json](service-zip-inventory.json) retain these public
metadata facts. The original MIT [inspect_manifest.py](inspect_manifest.py)
actually decoded the pinned binary XML using the retained AOSP
[ResourceTypes.h](sources/ResourceTypes.h) layout. It accepts only that exact
24,768B public metadata file. There was no Android/aapt/JVM/service execution.
Raw APK range bytes remain external, not in Git.

Google's tutorial still names the1.56.0 emulator APK; the current exact1.57.0
release metadata supplies its successor. The service and AAR binaries use the
**ARCore Additional Terms**, explicitly including release APKs in
[the release license](sources/LICENSE-1.57.txt). The runtime is proprietary; SDK
source/examples and the original application wrapper have separate licenses.
There is no paid-service or account acquisition proposed here. The existing
wrapper disables cloud anchors, geospatial and depth. Those configuration facts
are distinct from a promise that all service startup is offline.

## Offline and TCG are not established by the emulator tutorial

The official [ArCoreApk reference](https://developers.google.com/ar/reference/java/com/google/ar/core/ArCoreApk)
says `checkAvailability` **may query a remote service**, returning
`UNKNOWN_CHECKING`; even `SUPPORTED_INSTALLED` only proves a suitably versioned
APK is present, and Session creation may fail after an incompatible sideload.
The current wrapper is correctly AR Optional, gates preparation on supported
availability and explicit disclosure, then reserves the real native camera
broker before constructing/resuming Session. Preserve that path. Marking the app
AR Required to bypass compatibility checking would not validate this guest.

The guide describes a simulated room and camera movement controls, not a billed
cloud pose service. It documents x86-based emulators and excludes ARM emulators.
It does not establish this host's no-KVM TCG performance, a headless motion-control
recipe, a successful fresh offline compatibility check, or a physical error
bound. The existing unsupported/slow TCG limitation and retained boot failures
from [the earlier runtime work](../android-cloud-runtime-options.md) remain.
ARCore would not fix a guest that has not completed framework startup.

## Smallest useful next decision

There are two honest branches, neither executed or acquired here:

1. **No new large image:** retain the running guest unchanged. After it is ready
   and resources/ownership permit a separately declared experiment, an isolated
   AVD using the cached AOSP image plus VirtualScene and the exact98.8MB service
   could test actual availability and Session creation. This is **outside the
   documented Google APIs setup** and would require a new guest method, service
   download/install, exact APK verification and an explicit resource lease.
   Stop at unsupported/unknown; do not spoof features, required-app metadata or
   device properties. No full Google Apps bundle, login or paid route is justified
   merely to turn that result positive.
2. **Documented setup:** a fresh Google APIs image is a new large acquisition,
   not reuse of the cached AOSP image. The current official API35 x86_64 r09 ZIP is
   **1,738,815,903B**, SHA1`0103e6dab21290c4b9d16550a3ce99476f884eef`.
   API28 x86_64 r11 is1,102,721,597B. API27 x86 r11 is807,298,593B but does not match
   the current x86_64-only app artifact; no API27 x86_64 entry was found in this
   repository snapshot. Exact URLs/hashes are in
   [google-apis-candidates.json](google-apis-candidates.json). Expanded/allocated
   sizes and TCG startup remain unknown. Google ATD images from the existing
   research are smaller, but disabled drawing/AR camera support is unqualified;
   their name alone is not evidence they run this GL/ARCore route.

A concrete **application seam also remains**: the normal viewer already selects
`ArcoreIndoorSession`, but the double-gated auth-free `IndoorCloudSelfTest` menu
currently has capture/Basalt/OriginalFlow/authored modes, **no ARCore mode**. A later
small integration can mount the existing actual `ArcoreIndoorSession` in a separate
explicit local mode, using its real prepare/reserve/start/ACK/close contract and
aggregate status only. It must not require a customer plan or reuse a Basalt
Worker marker. Retain explicit disclosure and native broker ownership; require
actual SDK tracked updates and their ACK/close evidence, while keeping physical
up, clock mapping, positioning accuracy and walking direction unknown. Missing
service/unsupported scene is an informative result, not a fabricated pose.

The prior actual SDK/Expo API compilation already passed; this investigation does
not repeat it, create a second provider, or infer runtime success from it. Given
**unchanged current guest/no install/no new image** constraints, there is no newly
admitted ARCore motion test to launch now. The next finite task is the explicit
local ARCore smoke entry plus a separately authorized compatibility experiment,
not another speculative SDK wrapper or a forced positive source.

## Evidence scope

Read the prior ARCore/native build and cloud/ATD notes first; their hashes and the
read-only current source are in [reused-source-pins.json](reused-source-pins.json).
This lane read **849,588 successful response-body bytes**, including the strict
APK metadata ranges, under a2MiB body budget. HTTP404 response body was not read;
this is not exact TLS/wire accounting. Official guide content is CC-BY4.0/code
Apache-2.0; the retained AOSP header keeps its original notice. No large download,
APK/image install, guest launch/properties, native/Worker/source replay, app edit,
private data, vendor outreach or paid service occurred. Startup, offline support
and software-scene runtime performance remain unmeasured.
