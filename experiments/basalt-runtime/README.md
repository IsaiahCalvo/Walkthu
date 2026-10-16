# Established Basalt backend qualification

This lane executes original licensed Basalt components, not another own VO
baseline. Original source/dependencies/binaries remain in an external scratch
prefix. No sensor/GT rows, images, trajectories or binaries are committed.
Read the [frozen protocol](protocol.md), [source pins](source-pins.json),
[delayed-output source contract](delayed-emission-contract.md) and
[actual report](../../docs/research/basalt-runtime-results.md).

An external source prefix contains:

- `source`: Basalt commit `0f3b2b52c807f70ff4e2973ce253c73329eea7bc`.
- `headers`: its basalt-headers dependency `aa441ba3e51050c47ba1902537792a2e4db7e43d`.
- `deps`: hash-pinned source archives/extractions listed in `source-pins.json`.
- `tools-venv`: external CMake 3.31.6 and Ninja 1.11.1.4 tools.
- Separate component/headless build directories, never inside a source tree.

Source pin acquisition uses normal anonymous HTTPS Git fetches and checks exact
commit IDs plus clean trees. `acquire_sources.py --cache /external/deps --headless`
downloads only the pinned small dependency archives, verifies observed SHA-256,
rejects traversal/link/device entries and bounded extraction, and checks every
extracted file against its original archive before reuse. `run_headless_build.py`
verifies source/dependency pins before its bounded `-j1` attempt. Its timeout
terminates the entire compiler process group. The source archives' hashes are
observed primary-download hashes, not publisher signatures.

The component CMake target takes explicit external `BASALT_HEADERS`,
`EIGEN_SOURCE`, `SOPHUS_SOURCE`, `GTEST_SOURCE` directories. It compiles the
**unchanged upstream** `test_preintegration.cpp` and the authored clock/frame
boundary probe. The headless subdirectory separately attempts original estimator
and linearization sources with TBB/cereal/fmt/JSON/magic_enum, excluding GUI,
rosbag, calibration tools, image decoding/frontend and the GT-loaded batch runner.
That target is an experimental subset, not the stock build or a full image VIO
pipeline. Its empty-observation executable is a deliberate lack-of-visual-support
counterexample; it must never count finite inertial states as qualified positions.

Actual commands, build failures and results are in `results/`. The source build
budget is 900 s combined, with `-j1`; no second unbounded retry. The single optional
1.707 GB TUM-VI room1 download is conditional on a usable full image replay driver.
The data rights/MD5/frame metadata are audited but no data is needed for the
executed synthetic algorithm tests. The original Basalt BSD license does not
replace Eigen's MPL 2.0 or other dependency/third-party notice requirements.
