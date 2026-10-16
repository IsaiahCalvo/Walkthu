# Local full-estimator browser integration

Original host, supervisor and comparison integration: MIT (`LICENSE`).

The unchanged external `browser_wasi_shim` source is by bjorn3 and contributors,
commit `b068ec2c22d68581c48f2592f8cca1681bf71a98`:
https://github.com/bjorn3/browser_wasi_shim . Its package declares
`MIT OR Apache-2.0`; this experiment selects MIT. Both verbatim licenses are
retained under `notices/`, and exact acquired source/archive identities are in
`source-receipt.json`. No upstream code is copied into an application dependency.
The README explicitly calls the shim a partial WASI implementation. This host
admits only the actual pinned estimator's reviewed imports; unsupported exception
paths fail hard, and authored file/import/control failures are tested.

The reused original Basalt full-estimator module retains its separate BSD-3,
Eigen/MPL2 and other source/dependency terms, documented in
`../basalt-vio-wasm/THIRD-PARTY-NOTICES.md` and the pinned stage2 manifest.
No module/tool binary or raw input/output rows are committed or distributed.
Existing local esbuild/Playwright/Chromium are reused without package install.

Acquisition retained an initial LICENSE-name404 and strict whole-archive test
symlink rejection. A local extraction of only regular `src` files and notices
used the same downloaded archive, created/followed no links, and ignored the
unrelated test aliases. The selected runtime source is90,108B; archive872,670B.
No retry download, algorithm adjustment or customer data was involved.
