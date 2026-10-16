# Free cloud Android build path

The separately selected current-model Generic Flow variant accepts
`WALKTHU_GENERIC_FLOW_ASSETS_DIR`. Its nine-body namespace is independently
checked against `expectedGenericFlowManifestSha256` in the native Gradle source
before and after the build. `inspect.py --require-generic-flow` requires those
same packaged bytes; without that flag the inspector rejects the namespace.
Manifest protocol, MIME, per-file/aggregate bounds, WASM headers and duplicate
ZIP members are checked. The source inventory now includes the generic context,
generic Worker and native auxiliary runtime imports. These checks establish
packaged byte identity; actual Worker execution and physical accuracy require
separate evidence. No new generic APK has yet been built or executed.

The separate optional Original Flow build also accepts
`WALKTHU_ORIGINAL_FLOW_ASSETS_DIR`. Its eight-file namespace is verified before
and after Gradle against the exact manifest hash declared in the reviewed
native module's `build.gradle`; it cannot appoint its own authority from an
external manifest. The original seven-file assets remain independently pinned.
Use `inspect.py APK FRESH_REPORT --abi x86_64 --require-self-test
--require-original-flow` for that variant. The inspector rejects unexpected,
missing or modified optional assets, including an unrequested optional namespace.
These checks establish byte identity, not Worker execution or device accuracy.
The actual current external optional tree and 29 authored controls passed in
3.662s; see `docs/research/indoor-final-integration/original-flow-apk-assets-v1/`.
No APK containing this new namespace has been built or executed yet.

The installed Expo55 template (`node_modules/expo/template.tgz`) already includes
an Android application, Gradle9.0.0 and a development signing configuration.
Its exact SHA256 is
`a9de54d6e80a2d64c1312300111e0665dbe711dcde8ad3702fa9f7e323386588`.
Installed React Native0.83.6 requires NDK27.1.12297006 in its own
`gradle/libs.versions.toml`. The real ExpoCore native build uses CMake; the passing
Kotlin/Java API check deliberately excluded that native build and is not an APK.

The official Android repository metadata was actually read on2026-10-16:
`https://dl.google.com/android/repository/repository2-3.xml`,421568 bytes,
SHA256`237eefe28e55619d3e63d730f8994cc1ae6d9c171096f07a6c147297145787e6`.
It identifies `android-ndk-r27b-linux.zip`,663976775 bytes, publisher
SHA1`6fc476b2e57d7c01ac0c95817746b927035b9749`, under android-sdk-license
whose extracted text SHA256 is
`1f8729233617b193fd619213792ae16a41b95d2bbbf525dfe66998252ba68b16`.
Metadata/license/archives stay external. Android SDK terms apply to Google's
toolchain distribution; Walkthu's acquisition script is MIT. No paid build,
account login, EAS job, Apple membership or credentials are needed for this path.

`acquire-ndk.py` only acquires/checks that exact archive into its dedicated external
prefix, with a180s whole cap, exact byte cap, no retries, exclusive creation and
a6GiB free-space prerequisite. It does not extract, alter the existing SDK/cache,
compile, sign, install or publish. Actual acquisition passes:663976775 bytes in18.727s/180s, publisherSHA1
verified; computed SHA256
`33e16af1a6bbabe12cad54b2117085c07eab7e4fa67cdd831805f0e94fd826c1`.
See ndk-acquisition.json. The archive has9277 entries/2053781127 declared
unpacked bytes, including35 symlinks. `extract-ndk.py` actually passes in35.865s/180s; see `ndk-extraction.json`. It extracted and checked all9277 entries, including35 internal links;
it checks exact archive/inventory, paths, link chains, CRCs and revision, uses
a fresh external prefix and reserves4GiB after extraction. Extraction uses its dedicated external prefix; existing API tools/caches were unchanged. A subsequent
isolated Expo prebuild/native build will use one ABI and local development signing.
The workspace has no `/dev/kvm`; neither emulator execution nor phone success is
claimed. Existing tools/Gradle dependencies can be reused read-only where sound;
new native build output must have its own prefix and provenance.

Preserve the stable Expo Go lab/QR. A native Android test artifact cannot add new
native modules to stock Go or install on iPhone. No owner source installation,
Mac switch, new walk, production merge or customer-document upload is required
for cloud compilation. Eventual distribution must be explicit about native
installation, updates and platform support; an acquired SDK is not delivered
tracking. Complete the capture/estimator integration in parallel.

The isolated mobile/shared dependency install passes (788 packages, lifecycle scripts
disabled), and actual `expo prebuild --platform android --no-install` passes for
the separately named Android test variant. `prebuild.json` records input/log hashes.
It adds SDK55 WebView13.16.0, Expo Updates55.0.25 and direct JSfeat0.0.8. Ordinary
app configuration remains the default. The test variant uses a local native
fingerprint and a separate self-hosted manifest path; no hosted EAS build/update
service is invoked. The manifest is not published yet.

`build.py help` resolves/configures the real application;
`build.py planRelease` uses the actual release task graph with `--dry-run`;
`build.py assembleRelease`
builds a single arm64-v8a APK using the template's development signing key.
`build.py assembleRelease --abi x86_64` explicitly selects a separate emulator
build; the receipt and Gradle argument retain the selected ABI. Android35 ARM64
images cannot run on this x86_64 cloud host. The source-backed free software
emulation route and its memory/download limits are in
[`android-cloud-runtime-options.md`](../../docs/research/android-cloud-runtime-options.md).
No emulator or x86_64 APK execution is established by adding this build option. Both
use dedicated Gradle writes, the old dependency cache through Gradle's read-only
cache facility, verified local NDK/JDK/Gradle/CMake and existing system TLS trust.
Native downloads use the managed proxy with a1GiB per-attempt transport bound.
Actual build logs/artifacts stay external; source/tool hashes and process cleanup
are recorded. Actual configuration attempts and their failures are retained under
`results/`; the latest assembly timed out during native dependency compilation,
and no APK has been produced yet.
A generated APK alone does not verify sensor behavior or supply iPhone installation.

`build.py assembleRelease --abi x86_64 --self-test` explicitly requests the local
cloud smoke entry. It records the flag and sets both Android-variant/self-test
configuration gates; the default explicitly disables self-test even if the
calling environment has that variable. Inspect the embedded manifest before
claiming the entry is selected. This route never loads normal authentication or
sync and uses the actual capture/Basalt components with their explicit starts.
It provides no plans, accounts, raw-event store or synthetic position success.

After a real APK exists, run `inspect.py APK FRESH_REPORT --abi x86_64
--require-self-test`. It verifies the ZIP's actual Constants `assets/app.config`
package, exact boolean entry gates, dedicated update URL and fingerprint policy,
and reads the exact `assets/fingerprint` bytes. Installed Expo Constants generates
`app.config`; Expo Updates' Android `UpdatesConfiguration.getRuntimeVersion`
reads `fingerprint` verbatim when its native resource is `file:fingerprint`.
Do not trim that file or substitute the source configuration for packaged bytes.
Native resource binding, entry execution and update compatibility still need
their actual inspections/runs. Twelve authored ZIP controls pass; their receipt
is `results/embedded-metadata-controls.json`. That is not an APK or device pass.

Build-only ownership sampling is once per second; PID/start ticks, final process
group and subreaper cleanup remain. The original100ms replay helper stays
unchanged. Sampling is an observed-process ledger, not proof every short-lived
process was seen. This avoids spending a large part of native compile CPU on
repeated process scans; the prior attempt and its scheduler intervention remain.

The x86_64 attempt76129 failed its supervisor after1682.114s: the reused replay
helper capped the history at512 sequential process identities, and cleanup
repeated that exception before stopping Gradle. The closed proxy then caused a
later dependency download failure. Native compilation and D8 outputs remain
cached; no APK exists from this attempt. A bounded follow-up observed both exact
Gradle identities terminal (launcher exit1/JVM exit0), no live workers, and
unreapable PPID1 zombies; it does not relabel the failed run. See
`results/process-history-failure/` for original receipts and exact full-log hash.

Build ownership now uses a separate8192-identity finite history and enforces the
cap only while watching. Cleanup can discover/retire descendants even after the
cap trips, and adopted-child cleanup runs independently of helper failure. The
helper itself is pinned before/after a build. Five regression controls pass,
including an actual sleeping child terminated after a forced cap failure. A
fresh cached build is still required; these controls are not an APK pass.

The offline estimator build requires `WALKTHU_VIO_ASSETS_DIR` pointing to the
external `apk-assets` directory emitted by `experiments/native-worker-vio/assets.py`.
`apk_assets.py` requires the reviewed manifest SHA256
`e5cd3a83e7da0d49cc0ed6cf3d4d0a3679c1b7fa014f2ce9a8ceb065bf9629ae`, exactly seven
files and no extra directories or symlinks. It checks every byte count and SHA256
before and after Gradle. The original5,093,824-byte bundle and six tamper controls
remain in `results/offline-asset-verification.json`; they are historical, not
verification of the current bytes. The current seven-file tree is5,094,541 bytes
and contains the rolling-window/actual-optimizer-semantics fixes. See
`results/rolling-solver-assets.json` for its actual verification and rejection of
the superseded985d bundle.
The APK input guard also includes the RN estimator host/processor sources and
Metro configuration, not just the packaged WebView assets. Metro explicitly
watches the external source folder; a real resolved-config check passes.

Actual prebuild and XML inspection pass for the separate test variant's network
policy: cleartext is permitted only for127.0.0.1, with other domains forbidden.
See `results/loopback-prebuild.json`. This does not establish runtime WebView
connectivity, native asset-server execution or sensor accuracy.

The original30-feature/persistence/coverage startup-gate correction requires the
new5,094,358-byte bundle. `results/original-support-assets.json` verifies the new
seven bodies and rejects the old97d43d manifest. Earlier asset checks remain
historical. The native Gradle source pins the new manifest explicitly so a changed
bundle changes the native fingerprint; stale external assets fail configuration.

The later rolling-window and solver-outcome corrections require the current
e5cd bundle. Original visual and three-transition graph gates remain. The native
Gradle pin and APK verifier must agree before the next assembly. The985d and97d43d
asset proofs above remain historical; neither is accepted as current APK input.

New assemblies have a declared60-minute whole build allowance (configuration
help stays15minutes). Earlier20-minute cold dependency/native compile timeouts
remain failed; their valid cached objects are reused. This is a build-resource
allowance, not a change to the tracking RPC/frame/UI or test time limits. It does
not extend an already running attempt or certify any unexecuted task.

Every Android module now restricts NDK and CMake ABI filters in `finalizeDsl`,
after dependency scripts have configured their defaults. The previous arm64
property alone did not constrain Expo Updates, which actually began an extra
armeabi-v7a build after its arm64 library completed. Successful release plans and
assemblies must report only the requested ABI in actual task/dry-run headers;
configuration prose about unused ABIs is not counted. A passing dry-run proves
the configured graph, not compilation or a produced APK.
