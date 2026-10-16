# Actual CameraX handoff participant

This amendment links the capture producer to `project(':walkthu-camera-handoff')`, whose native singleton owns object tickets. It does not add a JS close-proof setter. The actual selected `Camera2CameraInfo.cameraId` stays private and is bound to the source session and binding epoch. Native reservation precedes camera binding; an unsuccessful reservation never binds. The native begin-bind marker is set immediately before `bindToLifecycle`. A pause/provider failure before any attempt can safely confirm never-bound cancellation and restore prior native history; an exception after a bind attempt remains owned and unknown.

The actual `CameraState` observer uses `observeForever` so lifecycle teardown cannot remove the only closure evidence. OPENING/OPEN/CLOSING are forwarded for the exact binding. Shutdown requests a broker-native close epoch **before** unbinding the producer's own Preview/ImageAnalysis use cases. Only a subsequently matching real CLOSED can seal release. Initial CLOSED, JS unmount, a software ACK, request completion, timeout and `unbind` return are insufficient. After five seconds the producer reports unknown closure and retains the one broker-owned observer; a later matching CLOSED may still recover. The observer never restarts retired capture and is removed after actual release. Unknown/failed closure blocks the next native camera owner.

`cameraHandoffProtocol()` / `getIndoorCaptureHandoffProtocol()` identify this implementation (`native-camerax-handoff-v1`) only. An older/missing implementation returns null and its consumer must mark its use unbrokered. Capability does not assert that a camera opened/closed, that another app cannot race it, or that every physical camera is absent.

Metadata, auxiliary units/ACKs, acquisition/clock/calibration unknowns, and candidate-only semantics remain unchanged. No source creates provider poses or walking directions. No stable lab/QR or app manifest is changed.

## Focused check boundary

The prepared direct compiler stage uses pinned existing Kotlin2.1.20, Android36, Expo55/Core, RN0.83.6, CameraX1.5.1 and lifecycle2.6.2 artifacts. It compiles all original module Kotlin with the real native broker, runs original authored pure state-machine controls, and checks the narrow TypeScript entry point. No Android classes execute in the authored JVM main; there are no API stubs, Gradle/tool/cache writes, downloads, camera/phone/APK or hardware accuracy claim.

The stage writes a fresh UUID pending receipt outside Git, checks source/tool inputs before and after commands, bounds execution to120 seconds (135-second external TERM watchdog with5-second KILL grace), and preserves nonzero/timeout cleanup evidence. It uses the previously audited descendant/subreaper helper and a measured512MiB free-space floor with8MiB per-file/64MiB generated-output limits; no8GiB reservation. Actual compilation/lifecycle evidence is **pending** in this source checkpoint.
