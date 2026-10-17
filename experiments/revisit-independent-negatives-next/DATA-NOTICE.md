# UJIIndoorLoc-Mag attribution and data scope

Source: Joaquín Torres-Sospedra, David Rambla, Raúl Montoliu, Óscar Belmonte,
Joaquín Huerta, **UJIIndoorLoc-Mag**, UCI Machine Learning Repository,2015.
DOI [10.24432/C5D311](https://doi.org/10.24432/C5D311).

The [official UCI dataset page](https://archive.ics.uci.edu/dataset/343/ujiindoorloc+mag)
explicitly licenses the dataset under [Creative Commons Attribution4.0
International](https://creativecommons.org/licenses/by/4.0/legalcode), permitting
sharing/adaptation for any purpose with appropriate credit. Exact page/API bytes
are hashed in the source evidence. This is a dataset grant, distinct from our
original software's MIT license.

Alterations in these aggregate results: inspect ZIP directory; select the first
lexicographic author line/curve/test file by metadata name; parse exact raw clocks
and source/footer syntax; schedule feature-blind windows with fixed16/.5s/stride4;
seal their inventory before numeric segment labels; inspect complete source-index
range coverage; mark unsupported ranges and continuous-pose/episode evidence
unknown. No coordinate interpolation, new pose, magnetic matching, calibration,
signal normalization or threshold fitting is performed. Complete alteration code
is included. Raw downloaded archive, selected sensor/coordinate rows and window
timestamps remain external; only hashes, counts and safe receipts are published.

The original dataset is not endorsed or relicensed by Walkthu. A source annotation
inconsistency is retained as observed uncertainty, not silently repaired.
