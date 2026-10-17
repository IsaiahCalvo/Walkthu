# Standalone NativeBatchV2 source availability

The separate `libwalkthu_basalt_batch_v2.so` retains the original Basalt and
dependency obligations in the complete `assets/notices` payload. This is not a
claim that the entire library is MIT licensed or a per-file legal certification.
The same libc++ runtime and its original notices accompany both libraries.

New Walkthu Java/JNI/envelope/witness glue is MIT licensed. Its exact source
closure is identified by source-plan SHA256
e40b182d0aeb9088f3c73a0b905739b30456d7fbdbc1f6df56b6f66f503381ea.
Source is available in IsaiahCalvo/Walkthu, feature/indoor-foundation, under
`experiments/native-basalt-jni/frontend-witness-v2` (source/build publication
commit cf2701f2; original producer source commit d39b57f6). See
https://github.com/IsaiahCalvo/Walkthu/pull/106 for the reviewable branch.
Exact facade and source/artifact build receipts accompany this APK under
`assets/v2-source-evidence`. These establish build provenance only; actual Android
JNI and separate Service execution require independent runtime evidence.

The standalone Android smoke source under
`experiments/native-basalt-android-smoke/v2-direct` is MIT licensed. It produces
the first Android JNI-interface proof without populating or bypassing the
production V2 availability gate. It does not qualify a V2 Service or physical
tracking accuracy. The TUMVI dataset notice and Kotlin original notices remain
separate complete payloads.
