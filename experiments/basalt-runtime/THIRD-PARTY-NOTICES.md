# Separate third-party rights

The scoped MIT license covers original Walkthu wrapper/harness code only.
Upstream source stays external and is not relicensed by this repository.

- Basalt and basalt-headers: BSD-3-Clause, copyright2019 Vladyslav Usenko and
  Nikolaus Demmel. The metadata-only source patch also retains that notice in
  `authored/BASALT-LICENSE.txt`. Exact commits and notice hashes are in source pins.
- Eigen: primarily MPL-2.0 plus additional BSD/Apache/MINPACK notices. Original
  headers remain unchanged; any future distribution must preserve applicable
  file-level/source and notice obligations.
- Sophus, fmt, nlohmann JSON and magic_enum: MIT, with their original notices.
- GoogleTest and cereal: BSD-3-Clause, with their original notices.
- oneTBB: Apache-2.0 plus the bundled ITT BSD notice in third-party-programs.txt.
- CMake: BSD-3-Clause plus Apache-2.0 Python wrapper notices. Ninja: Apache-2.0.
- TUM-VI data: CC BY4.0 under the author dataset grant; accompanying source is
  separately BSD-2-Clause. No raw dataset is vendored. Source/data rights and
  archive-internal notices must be checked independently before real replay.

No claim is made that this list completes the entire stock Basalt vcpkg dependency
closure. No OpenVINS/GPL code or proprietary positioning SDK is included. A later
binary distribution must ship applicable upstream/third-party notices separately.
