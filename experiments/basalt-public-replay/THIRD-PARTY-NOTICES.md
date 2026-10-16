# Separate source, dependency and input rights

Original Walkthu harness code in this directory is scoped MIT. No third-party
source, compiled binary, raw sensor recording, image, trajectory or reference data
is vendored here. The previous source audit and exact original notices are in
`../basalt-runtime/THIRD-PARTY-NOTICES.md`, source pins and its BSD notice copy.

- Basalt and basalt-headers: BSD-3-Clause; original estimator/frontend math remains
  external, pinned and unchanged. Eigen carries MPL2 and separate file notices;
  Sophus/fmt/JSON/magic_enum MIT; cereal/GoogleTest BSD3; oneTBB Apache2 plus ITT
  BSD. These are not relicensed by the harness MIT statement.
- New OpenGV source/package notices: BSD terms, exact Debian source/version/hash
  in `tool-acquisition.json` and installed notice hashes in the closure inventory.
- OpenCV4.10 includes its original Apache/BSD and bundled dependency notices.
  **The actual loaded native codec closure includes GDAL/Poppler with GPL2/GPL3
  notices. It is not wholly permissive.** `results/license-closure.json` records
  all169 observed loaded libraries and127 copyright notice hashes/labels. This
  local undistributed research executable adds no dependency to the Walkthu app,
  browser or Expo bundle. A future binary distribution needs a separate complete
  obligation/compatibility assessment. No silent Walkthu relicensing is claimed.
- The TUM-VI room1 data grant is CC BY4.0 on the author page:
  https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset
  Attribution: David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav Usenko,
  Joerg Stueckler, Daniel Cremers. The TUM VI Benchmark for Evaluating
  Visual-Inertial Odometry. IROS2018. Dataset archive is not distributed here;
  no internal README/LICENSE/COPYING was found among5,671 archive members.
  Author accompanying code is separately BSD2, not a data relicensing.

The closure inventory is a reproducible observation of this build, not a legal
opinion or a claim that filename/notice-label matching resolves every obligation.
