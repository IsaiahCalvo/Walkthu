# Native capture consumer: actual software ingress and remaining app integration

Source commits `17299e2477297f80166086d8c37b5bf1e29589d8` and `498afb873c4a86e695a23b28d977db36b0821f41` add only `indoor-capture-controller.ts`, its test, and `IndoorCaptureSession.tsx`. At that tested checkpoint, the actual native module, manifest/package/lock, CaptureScreen/media/audio, shared engine, iPhone lab and permanent QR were unchanged. The later composition source checkpoint below changes CaptureScreen explicitly. **The earlier frozen composition passed46 focused software tests/full mobile types, actual Android Metro production JS export and Hermes bytecode compilation. The additive native diagnostics now pass39 focused cases/full mobile types, with the initial composition barrier failure retained. Native API compilation, APK installation/device behavior and metric tracking remain separate unqualified gates.** Android API-class compilation remains a separate pending gate.

The controller gates the optional native view on an explicit Start and exact camera permission grant. AppState loss, Stop, unmount, malformed status, unexpected same-owner native epoch, raw source rollback and transport/processing failures retire the owner. Pending permission caller cancellation settles promptly even if the platform permission promise remains unresolved; late old grants/ACKs/processing cannot publish into the new owner. One frame and one IMU flight are retained across restarts, with no work queue. Old unresolved injected work stalls further processing and is discarded/ACKed by new owners rather than creating more in-flight processors. **Arbitrary injected async work and synchronous JS are not forcibly canceled or preemptible.**

With no real processor, pixels stay disabled and metadata is explicitly skipped with a transport receipt ACK. The provided processor factory actually runs the existing pinned JSfeat `VisualFeatureTracker` and `FeatureObservationAdapter` on strictly decoded canonical Base64 gray8, at most160×120 pixels. Admission is throttled to one processing attempt per100ms of native receipt time. This is a policy bound, not a measured device throughput claim. The built-in factory performs pixel software processing only: it does not implement IMU integration, calibration, VIO or position. Native IMU packets are validated/copied with raw accelerometer m/s² including gravity, gyroscope rad/s, exact timestamps and explicit receipt counts; a separate real IMU processor can be injected later.

Raw camera ns remains an exact decimal string, with whitelisted original clock ID/epoch/unit/semantics/timestamp-source property. Capture-result fields, source/output dimensions, crop, strides, rotation and explicit pixel transform survive the local observation handoff. The transform participates in tracker context resets. No camera ns is rounded into a claimed acquisition clock: canonical `captureClock` is null. Only native receipt-relative ms is derived from a bounded≤1h exact integer ns difference, retaining original receipt and origin ns and the mechanical derivation. Logical feature IDs/adapter-consumed watermark and software processing differ from transport ACK; **backend consumption, acquisition mapping, K/extrinsics, physical position and walking heading remain null/unknown**. Pixels and observations stay ephemeral/local; none are journaled, uploaded or saved here.

## Actual focused checks

The parent released one90s whole execution lease on unchanged `498afb8`. Initial external supervisor formatting failed before launching either child because tool metadata used `Path` dictionary keys. Its initial script, pending receipt and explicit failure metadata are retained. Only external metadata serialization changed to string keys; execution resumed against the same first-pending deadline origin, without a reset or source change.

Corrected execution passed **20/20 authored controller/actual-JSfeat tests** and **full mobile TypeScript** (`tsc --noEmit --incremental false`). The tests cover direct permission invocation, both old/new pending permission resolution orders, stale epochs/callbacks/ACKs, current-epoch mismatch loss, bounded in-flight work across restart, strict raw clocks/tokens/units/owned copies, transport rejection, exact metadata handoff, throttle/rollback, strict Base64 and real translated authored texture/texture loss/current feature IDs. They do not render the React Native component or execute native camera/sensors.

Actual child durations were4.409s tests and15.661s full types. Execution including the first metadata failure/correction interval was34.179s/90; cleanup0.166s; total34.438s. Source/config/package/lock guards stayed identical; original and final subreaper-owned sets were empty. Exact external receipt SHA256 is `7b99eab19245681614fa5d90690aa4067b4ad72a0e6f8271af414c3589db43f6`. Commands, scripts, logs, full test result, initial failure, source hashes and noncircular manifest are under `native-capture-consumer-focused/`. Additional canonical frontend hashes were recorded after the run and checked byte-identical to the executed Git commit; they are not mislabeled as separate pre-run measurements. No lint, native build/API, browser, hardware, application mount or whole-gate pass is claimed.

## Historical CaptureScreen mount proposal and Modal correction

The initial application proposal below was subsequently implemented and checked in this lane; real native API qualification remains separate:

1. Import `IndoorCaptureSession` and construct one `createIndoorFeatureProcessor()` with `useMemo` for the screen's mounted owner.
2. Replace `cameraOpen` with `cameraMode: null | 'media' | 'indoor'`. Existing Photo/video chooses media; a compact Android-only Indoor sources action chooses indoor. Changing mode does not grant permission, change physical floor or create a position fix.
3. Mount only the chosen mode's Modal and child: CameraCapture for media, IndoorCaptureSession for indoor. Use `onRequestClose` to retire that mode. Key indoor session by signed-in owner and walkthrough, and preserve independent master audio behavior.
4. Add real component-composition regression checks for exclusive media/indoor mounting, close/Android Back, owner/walkthrough changes and pending permission retirement. Do not replace RN Modal with an unrealistic always-rendering mock to manufacture a failing overlap test.

**Correction to the initial proposal:** unconditional JSX children inside the existing Modal do not prove an always-mounted Android camera. Exact installed RN0.83.6 `Libraries/Modal/Modal.js` checks `_shouldShowModal`: Android `visible=false` renders null; iOS may retain children through dismissal using `isRendered`. Explicit `cameraMode` establishes the new path's ownership and transitions; it is not evidence of a current always-on Android camera defect. Source/API build and hardware close timing are separate qualification levels. No CaptureScreen edits or composition execution occurred in this slice, and no owner walk is required for the next implementation.

## Initial CaptureScreen composition source checkpoint (before execution)

The proposed mount is now implemented as source in CaptureScreen, with an original CaptureCameraOwner helper and nine authored component-composition tests. It uses one media/indoor/null selection, a stable real JSfeat processor, owner/walkthrough+generation lease keys, capability-gated Android action, Android Back/Close and AppState retirement. No camera or permission is started by merely rendering the action. Existing photo/video callback storage and master audio startup are retained; opening/closing indoor sources does not call the audio stop path. Late retired media callbacks cannot close a new camera owner or begin another owner’s storage mutation. Already-started asynchronous file/database operations are not forcibly canceled or rolled back.

The tests render actual CaptureScreen, CameraCapture, IndoorCaptureSession and controller with authored React Native/Expo/storage hosts. Their Android Modal mock returns null when hidden, matching the inspected RN implementation; it does not simulate iOS dismissal, CameraX timing, hardware, native metadata or JNI. They are prepared but have NOT RUN. The earlier20-test/type pass applies only to498afb8; it must not be extended to this new composition without a separate focused execution. Native API compilation and then real application/runtime/device qualification remain separate. No native module, manifest, lock, shared engine, lab or QR files changed here.


### Composition boundary correction (source only)

Scope ownership now retires in layout commit, before passive effects and async continuations after that commit. Three additional authored controls cover an enclosing layout observer, Close/reopen during an unresolved copy, and owner/walkthrough changes during that copy. The composition suite now has12 prepared tests; none has run yet.

Media uses an explicit completed-old-capture policy: a retired callback cannot **begin** copying, but a copy admitted by the old current lease finishes its media row using the captured old owner/walkthrough/node/time. Close or a scope change cannot cancel that local file copy. This avoids leaving a completed copy unreferenced merely because its UI retired; it does not delete camera originals or copied files, claim rollback, retag media to a later account, stop audio, or close the later camera owner. File/database errors retain the existing failure behavior and are not a transactional cleanup guarantee. This local completion after retirement is deliberate; new work still requires a new explicit action in the current scope.


### Actual composition focused checks

On unchanged `17c12e884c7a23259c9e93fbf2de99407b54098f`, the separate120s whole lease passed **46/46 tests**:12 actual component-composition tests,20 controller/actual-JSfeat tests, and14 existing audio startup cases. Full mobile TypeScript passed. Test command wall time was14.966s and types11.445s; measured execution27.019s, cleanup0.157s and whole27.360s. Eleven source/config/module/package/lock guards stayed unchanged; original and final subreaper-owned process sets were empty. There was no failure, source edit or retry in this composition attempt. The original leaf supervisor formatting failure remains preserved separately.

Exact external attempt is `527bb3af-3be5-47d3-bb6d-f1b387e5d403`; receipt SHA256 `28d381b1b1fd602d902ce481da03ff88f229dc8a0788da3c35ada80f73425c1c`. Commands, script, source freeze, full results and logs are in `native-capture-consumer-focused/composition/`. Additional canonical frontend/media/audio source identities were recorded afterward and matched against the executed Git commit; they are not mislabeled as independent pre-run guards. The component hosts prove software ownership/storage-call behavior, not real Android permission behavior, camera resource closure or acquisition correctness. No lint, actual native API build, Metro export, installed application/device or physical positioning pass is inferred.

Next build proposal is a separate bounded free/offline **Metro Android JS export** using installed Expo CLI with `--platform android --no-bytecode --max-workers 1` and an external output directory. This will exercise the real application's canonical frontend imports and production bundling. It has not run; it neither creates an APK nor publishes to EAS/phone/lab. Native API compilation and actual device/runtime qualification remain separate requirements.


### First actual offline Metro export: failed, retained

The separately authorized production Android JS export actually executed the installed Expo CLI with `CI=1`, `EXPO_OFFLINE=1`, `EXPO_NO_TELEMETRY=1`, `NODE_ENV=production`, `--no-bytecode` and `--max-workers 1`. It failed exit1 before producing any bundle: Metro could not resolve the existing `@react-native-community/netinfo` import from `syncCoordinator.ts`. No source/config/package/lock change or retry occurred. Runtime was131.353s, cleanup0.518s, whole131.991s within the190s cap; original/final owned processes were empty. All113 source/config and three CLI hashes stayed unchanged. Exact external receipt SHA256 is `ea0ac994d020de1b9a13c7f911f2673e2196abb9aad1be8012696cb212f2a883`; the exact supervisor, plan, receipt and logs are preserved under `native-capture-consumer-focused/metro-initial-failure/`. There are zero exported assets/bundles. The offline/telemetry flags are configured CLI behavior, not an OS egress sandbox claim.

Source-only diagnosis found NetInfo11.5.2 present in the existing installed **nested app** dependency tree; its declared `src/index.ts` entry exists. The agent's entire mobile `node_modules` is a symlink to another worktree's nested dependency tree outside this Metro workspace. Root-hoisted packages were traversed, but that nested installed dependency was not resolved. Installed Expo Metro defaults derive watch folders and module paths from this project's workspace and app, while the autolinking sticky resolver uses the resolved package origin. A minimal environment repair is to copy the exact existing small nested app packages locally (excluding mutable `.vite` test cache), with pre/post file-hash and lock-version identity. This requires no production config/package/lock change, fetching, new version or native build; a separate re-export must determine whether it resolves the actual failure. No successful Metro export is claimed yet.


### Reversible local dependency-layout repair

With explicit parent authorization, only this isolated worktree's mobile `node_modules` symlink was replaced by a local copy of the exact existing nested installed packages. The six package roots contain1,908 regular files and6,997,289 bytes; mutable `.vite` cache was excluded. All copied source/destination file hashes matched before and after, six versions matched their unchanged lock entries, and113 application/config/package/lock guards stayed identical. Root dependencies and the native B0 build's source/caches were untouched. No fetching, package install, new version, production config, type/test or Metro command ran during repair. The operation took9.255s; it is reversible by moving the local copy out and recreating the original symlink.

Exact repair receipt SHA256 is `12bdcf0662dcf2467f701ce030f90f6abfc7d66f34334b6f19a75ea3490675b7`, with external full-file inventory SHA256 `5d9b151175eb6929035c4733ae8ec823ddf04ed582449081d691c1fd5b474659`. The initial receipt text mistakenly said seven package versions; its actual six-entry inventory was always correct, and its bytes are retained beside the corrected count/full commit metadata. Small receipts/manifest are under `native-capture-consumer-focused/metro-environment-repair/`; the complete dependency inventory remains external. The initial failed Metro export is preserved unchanged. A fresh separately bounded offline export remains necessary; the source-only diagnosis has not become a bundling success claim.


### Repaired-environment Metro re-export: canonical import failure retained

On unchanged product17c12e8 (proof-only HEADa231f40), the separately authorized same-flags/fresh-output/fresh-TMP export passed113 source/config, three CLI and both1,908-file exact nested dependency guards. It resolved the former NetInfo failure, then actually failed exit1 on the canonical `../../../../../experiments/visual-features/tracker.js` import from the new controller. That filesystem path is correct and its file exists. There were zero exported artifacts; no config/source edit or blind retry occurred. Measured execution164.310s, cleanup0.132s and whole169.150s including final identity scans stayed within190s. Original/final owned process sets were empty. Exact receipt SHA256 is `b90b195abfcea6f098d68ecb36eb5fc0e36570bfbe528483f69ea0c116da0966`; supervisor, plan, actual error and source diagnosis are preserved in `native-capture-consumer-focused/metro-repaired-failure/`.

Installed Expo's default `getWatchFolders` source declares root `node_modules` plus workspace package directories; the canonical frontend's `experiments/visual-features` directory is outside those roots. The real failure is consistent with that missing file-map coverage; an actual resolved-config query has not run. Proposed minimal fix is a real mobile Metro config extending Expo defaults and adding only that canonical directory, preserving the frontend/vendor implementations and avoiding aliases, duplicate code or math changes. Config ownership/parent source review precedes execution. Actual Metro success, native API compilation and hardware/physical tracking all remain unqualified.


### Narrow mobile Metro config (source only)

With explicit ownership delegated, `apps/mobile/metro.config.cjs` now uses the installed Expo package's documented `getDefaultConfig(__dirname)` convention and appends only the canonical `experiments/visual-features` directory to its existing watch folders. Installed Metro's config loader recognizes `.cjs`. All default resolver, transformer, serializer, workspace roots and other fields are retained. No alias, broad workspace watch, copied frontend, package/lock, native/module or numerical change was made. This necessary application bundling correction remains unexecuted while other bounded lanes own CPU; both previous real failures remain preserved. A fresh declared same-flags offline Android export is the next check, not a qualified native/device provider claim.


### Actual Metro export with canonical watch root: passed

On frozen `f98cccd248672b0d76bab520bb2c34672c829df1`, the reviewed13-line mobile Metro config successfully enabled the actual canonical frontend import graph. The same installed offline/no-telemetry/single-worker/no-bytecode CLI completed exit0, bundling **932 modules** from the real Android application entry. It produced two external files totaling2,046,341 bytes; the2,046,192-byte Android JS bundle has SHA256 `70b4e9743d0587e5b018069a967ab7cd31b7f5c7407de386a161bb662a4e015a`. Source bundles/assets were not copied into Git.

Execution110.112s, cleanup0.085s and whole111.105s including postchecks stayed within the separately declared180+10/190s caps. All114 source/config pins, three CLI pins and both exact nested dependency trees remained unchanged. Original and final owned process sets were empty. Exact external receipt SHA256 is `f58e1ec677e1bb3b2bd9d19942d0b43024b24af231d92eb72f9bdf114cfecb53`; small actual receipts/logs/aggregate/source plan are under `native-capture-consumer-focused/metro-config-passed/`. No source or dependency change/retry occurred inside this successful attempt. The two earlier failures and local-layout repair evidence remain intact.

This closes the actual mobile **JS composition/import/bundling** gap: the optional capability-gated screen and canonical JSfeat/current-feature-ID processor are in a real application bundle. The46-test composition evidence remains software-host execution only. This export did not generate Hermes bytecode, build an APK, execute native CameraX/Expo classes, install on a phone, synchronize sensors, calibrate a camera, consume observations in VIO or produce a physical position. The action continues to state position unavailable. Native API compilation and then device/runtime/physical qualification remain the next distinct gates; paid EAS and another owner walk were not required for this result.


### Hermes compatibility source investigation (not executed)

The existing installation includes the free Linux x86-64 static `hermes-compiler`0.14.1 executable:3,787,344 bytes, SHA256 `b4c37f09410c6c6c0ce90df00eb270dc257d2184c85ca320382ebe06057f2a14`. RN0.83.6 pins this exact dependency and its Hermes version.properties agrees. Expo55's installed serializer explicitly resolves this RN0.83+ compiler package and invokes `-emit-binary -out <output> <input>`, adding `-O` for minified builds. No download, compiler invocation, version command or runtime has run in this source investigation.

The actual2MB exported bundle contains BigInt constructors/literals and DataView calls. The newer current-root shared activity time-bin source also uses BigInt constructors and DataView float64/uint32 operations; its distinctive cadence marker is absent from this earlier isolated bundle, so the new cue's inclusion or execution is not claimed. Installed JSI interfaces expose BigInt and RN type declarations mention DataView; these are interfaces, not evidence that a particular installed phone runtime implements the built-ins correctly.

A separate30s execution+5s cleanup proposal freezes the actual compiler/bundle hashes, installed references and tiny authored positive/invalid-syntax inputs. It would record the compiler's real version, compile the authored BigInt/DataView syntax, require actual parser rejection of malformed input, and directly compile the existing Android bundle with Expo's production flags. It would not rerun Metro or execute the bundle/semantic assertions. HBC files remain external; only hashes/sizes/header/version/logs would be published. Exact plan SHA256 is `3b6126c481cea2b3f6cf5b2d932782962ca88af050abbe904319e4dc71ad0b1b`, copied with the authored source fixtures under `native-capture-consumer-focused/hermes-source-plan/`. Parsing/bytecode acceptance and an HBC header do not prove runtime built-in semantics, APK engine/bytecode-version compatibility, native APIs or hardware tracking. Execution remains pending a parent CPU grant after B0.


### Actual existing-tool Hermes bytecode compilation: passed

The separately authorized35s whole attempt executed the frozen existing Linux compiler without downloading/installing or rerunning Metro. All four stages passed: actual version command exit0; authored BigInt-literal/constructor/DataView compile exit0; malformed syntax rejected by a real parser error/exit2; existing2MB actual Android bundle optimized/compiled exit0. The **installed npm/compiler dependency is0.14.1, while the executable actually prints Hermes release0.12.0 and HBC version96**. These distinct identities are retained without assuming a phone engine version match.

The external Android HBC is3,268,259 bytes with SHA256 `3d59e8ed08a5b5fba3746cff049462903192fc9edf3b72cabde92415cae61ce8`; the authored fixture HBC is1,496 bytes. Both have the real Hermes magic/header and version96. Execution9.481s, cleanup0.087s and whole9.627s stayed within30+5/35s; all12 input/tool/reference identities remained unchanged and original/final owned sets were empty. Exact receipt SHA256 is `b63312a620a704d3963ec92712c5acc4834ed397a02cf34ea7a267ff9a1cc03f`. Small proof artifacts are under `native-capture-consumer-focused/hermes-compile-passed/`; bundle/HBC files remain external.

The compiler emitted48 warning headers, including47 undeclared global names and one direct-eval warning. They are preserved as diagnostic messages/hashes. The2,157,460-byte raw full-bundle compiler log contains minified source lines, so it remains external and is represented by its exact hash/size; source/context/caret lines are excluded from the published diagnostic summary. Compiler warnings were not silently dropped, fixed or interpreted as proof that native polyfills exist.

This establishes parsing and bytecode generation for the exact exported application's BigInt syntax and DataView references. It does **not execute the authored semantic assertions**, test DataView bits/BigInt arithmetic under Hermes, boot the application, prove the newer shared cue was bundled, verify a native runtime's HBC compatibility, compile CameraX/Expo APIs or qualify physical tracking. No source/config/package/lock changes, APK, paid service or owner walk were involved. Actual native API and eventual device/runtime qualification remain separate work.


### Scoped native diagnostics source checkpoint (not executed)

The controller now preserves the existing native frame's four cumulative drop-counter fields and the IMU batch's dropped-sample/dropped-batch counters as exact canonical nonnegative signed-Long decimal strings. Reported zero remains `"0"`; absence/null is explicitly unknown, and malformed, numeric, noncanonical or overflow values become a failed diagnostic with null value. Invalid optional diagnostics do not silently become zero or change the existing core frame/IMU candidate admission rules. Actual processing, receipt ACKs and backend consumption remain distinct; backend consumption, camera calibration/extrinsics, physical pose and heading stay null.

Native status retains bounded raw state/reason and exact receipt-only ns. Sensor availability preserves the native `requested`/`unavailable`/`failed` labels; requested means listener registration was requested, not sensor output, cadence or position quality. Native failed registration stays failed. Period is explicitly a requested integer microsecond value, never measured frequency; current native `observedCadence:null` stays unknown and unsupported future non-null cadence shapes are failed/uninterpreted.

Metadata consists of four immutable bounded latest-record slots (status, latest explicit sensor report, frame and IMU), tagged by JS generation, native epoch and exact transport token where one exists. The explicit sensor report retains its own native status/receipt provenance when later camera status omits sensors; omission does not retroactively become another sensor observation. No event history, sum/difference or inferred reset is created. Geometry/frame epochs do not reset session counters. Stop/restart clears diagnostics; a failed/rejected status can be retained with its retired generation and `envelopeAccepted:false`, then a fresh explicit start clears it. Old tickets and late async completions cannot update a newer owner. Validated packet diagnostics survive the immutable local processor/feature-observation handoff without pixels, journals or uploads.

The compact source screen adds native reason/sensor labels and explicit ACK-drop/request fields. No counter is rendered as zero merely because absent; long display reason text is capped while full bounded metadata remains in the snapshot. Seven additional authored regression cases cover missing/zero/large exact counters, malformed/overflow values, failed/unavailable sensors, last-explicit report provenance, scope/epoch/stale callbacks, status failure retention, owned immutable feature handoff and geometry changes. There are27 prepared controller tests total; this delta has not run, and previous tests/Metro/Hermes results are not borrowed into it. Planned next check is39 focused cases (27 controller plus12 actual composition) and full mobile types under a separately granted90s whole lease. No native module, CaptureScreen/camera ownership, Metro config, package/lock, shared source or lab/QR change is part of this delta.


### Initial diagnostic focused phase: one composition barrier failure retained

The separately authorized unchanged64dc8b3 focused phase actually ran39 tests: all27 controller cases passed, and11/12 composition cases passed. The scope-change composition case immediately observed nativeMounts1 instead of2 at its existing line123 assertion. The supervisor stopped on that exit1; full mobile types were not executed. Execution25.662s, cleanup0.115s and whole25.854s stayed within90s;16 source/config guards stayed unchanged; four tool identities were captured before execution and original/final owned sets were empty. Exact receipt SHA256 is `99534ed23f969ed2c391240584daada852a5d1a0e10401ce14d2690cfb38a2bb`; the failed result/logs are preserved under `native-capture-consumer-focused/diagnostics-initial-failure/`.

Source order identifies a missing fixture barrier: the authored native host returns its test-id in render, but increments nativeMounts and sends warming in passive useEffect. The helper had awaited only findByTestId. A DOM finder does not assert that the later host effect has run. The narrow correction now awaits exactly one additional native-host mount after every explicit Start, using the existing bounded waitFor. Existing expected mount counts, two explicit permission starts, old-owner retirement, component/counter assertions and all product code remain unchanged. This is an authored fixture synchronization correction, not an assumption that the failing result passed or a hardware finding. Corrected39 tests/full mobile types remain pending a new parent lease; no retry occurred during Android8.


### Corrected diagnostic focused phase: passed

The separate90s corrected phase on3dccab5 actually passed **39/39 tests** (all27 controller and12 actual composition-host cases) plus full mobile TypeScript. Product64dc8b3 was unchanged; the only fixture correction awaited the passive native-host mount after DOM commit, retaining every original expected count/two-start/old-owner assertion. Tests took30.151s and types14.873s; measured execution45.065s, cleanup0.107s and whole45.260s stayed within the90s cap. Sixteen source/config and four tool identities matched before/after, and original/final owned process sets were empty.

Exact external receipt SHA256 is `803e17f1d1aa4e35f4c86ab20c2ee5bf7637a1e0e4adcbbab506fbc44e9781a8`. Commands, freeze, logs, full test results and aggregate are retained under `native-capture-consumer-focused/diagnostics-corrected-passed/`; the initial38/39 result and genuinely unexecuted first-phase typecheck remain preserved separately. No source edits or retries occurred inside this corrected phase, and no further checks followed the pass. This validates scoped immutable diagnostic preservation/unknowns and authored component ownership with static mobile compatibility. It does not execute Android sensor APIs, observe native counter accuracy, derive cadence/position, consume data in VIO or establish hardware qualification. Prior Metro/Hermes results remain tied to their earlier exact product snapshot; this diagnostic delta did not rerun those tools.

## Compiled native metadata/getter/auxiliary consumer: new source-only checkpoint

Based on root a65f6e2, a NEW branch preserves the earlier dc82f51 diagnostics
checkpoint and uses the real compiled512f8ca additive native API. Four owned
mobile source/test files now wire the optional elapsedRealtime native getter,
separate raw auxiliary stream, and shared checked metadata normalizer into the
existing mounted IndoorCaptureSession and feature processor. Their exact four
source hashes and four read-only contract/helper inputs are in
`native-capture-consumer-focused/metadata-source/source-freeze.json`.

**40 controller cases +4 actual-component cases are authored but UNRUN.** Full
mobile typing/lint and existing12 composition cases have not been rerun on this
source. Native API10/old39 mobile passes are historical prerequisites, not this
consumer's execution evidence. No camera source, data, clock, native, package,
CaptureScreen, manifest, Metro, lab or QR changes occur here.

Clock reads happen only in an explicitly started active native session, after
its admitted native epoch and actual view handle exist. Exactly one actual
native call may remain in flight across stop/restart; a new generation does not
spawn another pending call. At most one completed read starts per host second.
The actual JS send and promise-receipt performance times enclose the native
MAIN elapsedRealtime read. Scope, raw exact decimal ns, response status/reason,
send/receipt, and the returned bracket are immutable. Older missing-method,
unavailable, failed, malformed/overflow/foreign-epoch and host-clock rollback
remain distinct. A late old reply cannot publish into a newer owner or clear
its state. Native calls are not preempted; a permanently unresolved old method
keeps later clock reads unknown, independently of camera/sensor capture.

The relative-rate bound is ALWAYS null in this production caller. Therefore
mapIndoorClockBracket returns UNKNOWN rather than a guessed zero bound or
first-callback offset. Camera/IMU family binding is separately checked; this
clock-read result never supplies acquisition timing, video calibration, camera
IMU extrinsics, backend consumption or a metric pose. No 19-digit ns is converted
to a JS integer. A per-generation/native-epoch/transport native-read watermark
compares exact BigInt values across actual reads; a decrease latches FAILED and
retires all brackets for that scope until a new owner scope. Equality remains
unknown resolution/rate, not evidence of measured zero elapsed time. The source packet and derived receipt-relative frontend clock
remain distinct.

The shared frame normalizer receives raw native metadata plus an independently
constructed current expectation: admitted native session, separately validated
copied frame/source timestamp, declared producer namespaces, and primary sensor
registration IDs only when the actual current IMU status said requested. It
does not pass raw optical/binding/registration metadata back as its own expected
identity. The exact native string IDs end in `registered-accelerometer` and
`registered-gyroscope`. Geometry epochs remain logical candidate provenance,
not a physical optical ID. Owned bounded raw metadata and checked failure/unknown
component decisions accompany real JSfeat observations; no arbitrary extras or
pixels enter snapshots. Older missing metadata stays unknown. Current native
unknown K origin/matrix population/physical sensor binding cannot be qualified.

Auxiliary batches have a separate <=32-sample parser, per-kind exact monotonic
source/receipt clocks, increasing auxiliary observation ordinal, one processing
flight and independent native receipt ACK. Pressure stays hPa/scalar; magnetics
stay uT/device axes. They are not added to IMU, pressure-floor, orientation,
heading, fused estimator or pose output. A bounded optional processor can consume
the actual immutable samples; its software completion and transport ACK still
leave backendConsumedWatermark null. Counter overflow/missing fields retain
failed/unknown diagnostic states. Malformed/backpressure/ACK failures retire the
source rather than silently dropping into a successful zero count. New raw IMU
registration/observation reports remain metadata, not sensor identity proof.

The compact existing source UI shows auxiliary availability/count and unknown
clock state. A separate auxiliary status cannot overwrite the prior explicit
accelerometer/gyroscope availability report. Four authored component cases mock
only the RN/native host while invoking the actual component and controller:
explicit start/getter, real onAuxiliary->processor/ACK, old-runtime method absence,
and app-state retirement/late callbacks. They are software-only tests awaiting a
bounded lease; no device or bridge execution is claimed.

### Actual metadata consumer focused result on1dd3431

The separately authorized90s phase actually passes all56 tests (40controller,
4realcomponent-with-authored-host,12unchanged CaptureScreen composition) and full
mobile types. Test command exits0 in15.069482s; full-mobile-types exits0 in
13.708733s. Execution28.815304s, cleanup0.075809s, whole28.941608s/90.26 source
and4 actual tool hashes remain unchanged before/after; original/final owned
process inventories are both empty. No further runtime followed this pass.

External attempt2043073a-001c-4e57-aac4-906c68143702, actual receipt SHA256
64ad370c6efe499b176bddfa9a0d791fee951ee152749f10cc9cf03a4a8ea96f.
Small original receipt/logs/runner/aggregate and a noncircular publication
inventory are committed in `native-capture-consumer-focused/metadata-passed/`.
The source-only/unrun statements above describe their historical checkpoint;
this actual result applies to the corrected frozen1dd3431 source. No native
bridge, Android device, source synchronization, physical accuracy, qualified K,
extrinsic or metric-position claim follows from these authored software checks.

The first metadata aggregate mislabeled Vitest's11 suites (including describe
blocks) as testFiles. A metadata-only correction records3 actual testResult files
and the original11-suite count separately, preserving the original aggregate.
All56 assertions, command exits, receipts, source hashes and durations are unchanged.
