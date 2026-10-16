# Source and dependency rights

Original scheduling adapter, preparation/build/runtime/replay and tests are MIT;
see `LICENSE`. The deterministic patch adapts pinned Basalt source and retains
its BSD-3-Clause obligations; see the complete `BASALT-LICENSE.txt` and the exact
upstream license notices in the read-only verified cache. No upstream numerical
code is reimplemented in JavaScript or replaced by authored analytic outputs.

Basalt `0f3b2b52c807f70ff4e2973ce253c73329eea7bc` and basalt-headers
`aa441ba3e51050c47ba1902537792a2e4db7e43d` are BSD-3-Clause. Exact archives,
version/source URLs, digests and dependency license-file hashes remain in
`../basalt-runtime/source-pins.json` and its `THIRD-PARTY-NOTICES.md`.

This build uses existing Eigen 5.0.1 (MPL-2.0 and per-file notices), Sophus 1.24.6
(MIT), cereal 1.3.2 (BSD-3-Clause), fmt 11.1.4 (MIT), nlohmann/json 3.11.3 (MIT),
and magic_enum 0.9.7 (MIT). Their licenses remain in their verified source
archives/extractions; generated binaries stay outside Git. The native kernel
links the existing oneTBB2022.0.0 library (Apache-2.0 plus bundled ITT BSD notice) from
the pinned original native build; its license/source hashes remain in the
original dependency inventory. The WASM kernel uses the original small serial
compatibility API, does not link oneTBB, and is not a general TBB replacement.

The existing WASI SDK 27 is reused read-only; LLVM/Clang, libc++, libc++abi,
compiler-rt and wasi-libc retain their own included licenses and notices. The
published archive digest and the extracted regular files are verified before
building. No SDK/source archives or binaries are redistributed here. Any later
binary publication needs the actual dependency/source notices packaged with it.
The existing ideal calibrated authored fixture is reused locally; no TUM-VI
sensor recording or customer document is acquired or included.
