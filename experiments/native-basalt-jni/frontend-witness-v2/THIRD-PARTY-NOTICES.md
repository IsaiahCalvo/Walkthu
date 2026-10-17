Original JNI, context-integrity, batching, source preparation and controls are MIT.
The cached Basalt and basalt-headers sources retain BSD-3-Clause notices. Their
exact commits are0f3b2b52c807f70ff4e2973ce253c73329eea7bc and
aa441ba3e51050c47ba1902537792a2e4db7e43d. Generated glue does not relicense them.

Eigen5.0.1 retains MPL-2.0 and its individual additional notices. Sophus1.24.6,
fmt11.1.4, nlohmann/json3.11.3 and magic_enum0.9.7 retain MIT notices; cereal1.3.2
retains BSD-3-Clause. The serial TBB compatibility source is original MIT and
does not link the stock oneTBB library. The selected Edward Rosten FAST source
retains its BSD-style notice and extraction provenance. No full OpenCV library,
GPL optimizer dependency, WebView, proprietary positioning runtime, or network
service is linked by this target.

NDK27.1.12297006/Clang18.0.2 and the libc++ runtime retain their LLVM/Android
licenses. A future APK must package the exact linked runtime and dependency
notices and meet Eigen source obligations. The current source inventory is not
a legal/full-distribution closure audit. No upstream source archives, SDKs,
libraries, APKs, models, customer pixels or sensor recordings are vendored here.
