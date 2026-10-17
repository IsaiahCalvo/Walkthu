# One historical libc++ stripping comparison

This is a prospective bounded comparison, not a new NDK build or app/service test. The full NDK685c… build remains HELD.

The actual cached Gradle log9f8875d7… line4381 names NDKr27b `llvm-strip --strip-unneeded -o <stripped output> <merged input>` for x86_64 libc++_shared.so. The later41ee APK buildd9da… line2897 reports the strip task UP-TO-DATE. The cached AGP8.10.1 StripDebugSymbolsRunnable bytecode corroborates that exact argument sequence. A read-only javap disassembly was used for source investigation; no AGP task, strip tool or library was executed. This does not separately attest which AGPversion the laterbuild loaded. The measured logged flags suffice for the single prospective transform; do not try alternate flags based on the resulting bytes.

`source-evidence.json` pins the full logs and cached class/JAR hashes and retains the exact relevant command. Existing APK41ee7459… and cached NDKruntime220f0480… remain untouched.

Exact prospective plan SHA256 `fdedb53a3cf727a8c91efbb2c3c55a181f7ac4a4c74409dea8c497756c48313a`:

```
timeout --kill-after=5s 40s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B /workspace/scratch/indoor-basalt-native-quality/experiments/native-basalt-ndk-build/runtime-compare/run.py fdedb53a3cf727a8c91efbb2c3c55a181f7ac4a4c74409dea8c497756c48313a
```

CPU1, own256MiB engineering summed-RSS estimate plus root1.25GiB future-growth charge (current mobile768+512MiB). Fresh conservative shared15GiB/OOM0 and protectedtmp512MiB/overlay128MiB reserves must fit. Internal40s(work25+cleanup5+post10), external40sTERM+5sKILL45s hardbound, one22s child phase,8MiB total freshworkspace output, subreaper/all-state ownedcleanup. The compared APK is hashed whole before/after; the sole selected member read is bounded to2MiB and exact known size/CRC. No full APK extraction or copy.

The child copies only the cached NDKruntime into its new workspace output, applies the one logged strip command to that ownedcopy, then reads ELF64/x86_64 headers/buildIDs/dynamic symbols from the source copy, stripped copy and bounded selected APKmember. The member and ownedruntime binaries remain external; Git receives hashes/counts/aggregate verdict only. Dynamic symbol comparison includes values/sizes/types/bindings/visibility/sections/names, with sorted canonical records. Exact whole-byte equality is reported separately from matching buildID/symbol sets. Missing evidence never becomes an ABI/runtime pass.

A completed comparison can report either identical or different. An identity result establishes only whether this cached exact historical transformation reproduces the stored APKmember. It does not select/override a future APK runtime, attest mapped pages/Service, establish all RN/Expo compatibility, or demonstrate Android/thread-isolation execution. Difference stays unqualified with no fallback flags. Original artifacts/source/tools must remain unchanged, with finalreceipt+matching mandatoryterminal+actualtool0+owned0.

Status: source/AST/JSON preparation complete; strip/readelf/comparison UNRUN pending root lease. No compiler/model/estimator/GT/hardware work authorized here.
