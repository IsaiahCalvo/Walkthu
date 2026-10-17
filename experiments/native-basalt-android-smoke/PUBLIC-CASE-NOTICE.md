# Public measured test input attribution

This cloud smoke packages a fixed eight-frame excerpt and corresponding
author-paired IMU rows from the TUM VI dataset, room1, under Creative Commons
Attribution4.0 International (CC BY4.0):

https://creativecommons.org/licenses/by/4.0/

Dataset and author license statement:
https://cvg.cit.tum.de/data/datasets/visual-inertial-dataset

David Schubert, Thore Goll, Nikolaus Demmel, Vladyslav Usenko, Joerg Stueckler,
Daniel Cremers. The TUM VI Benchmark for Evaluating Visual-Inertial Odometry.
IROS2018.

Changes: the previously checksummed public source images were transformed using
the existing320x240 INTER_AREA float64 then floor/256 gray8 profile. The existing
model uses its sealed pixel-center anisotropic calibration map. Each published
IMU CSV row is retained without interpolation, with the first strictly later
row supplied separately to pump. Original frame/clock/vector provenance and
actual derivation identities are retained in the external case and private app
journal. This excerpt and the smoke do not imply author endorsement or physical
camera/IMU timing, pose, heading or map-accuracy qualification.

Keep this notice and the license link with the APK and its accessible source.
The separate native redistribution bundle covers library components and does not
replace this dataset attribution.
