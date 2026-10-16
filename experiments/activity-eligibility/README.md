# Original causal activity eligibility pilot

This is a fixed-rule, rotation-invariant **periodic motion candidate**, not
proof of walking and not a heading/position estimator. It executes on a bounded
four-subject HARTH v1.2 subset. The data is CC BY 4.0 under UCI dataset 779;
retain attribution to Aleksej Logacjov, Kerstin Bach, Atle Kongsvold, Hilde Bremseth
Bårdstu and Paul J. Mork, *HARTH: A Human Activity Recognition Dataset for Machine
Learning*, Sensors 2021, DOI 10.3390/s21237853; data DOI 10.24432/C5NC90.

No upstream code/model is reused. The author's MIT code license is separate
from the explicit dataset CC BY grant. HAPT was acquired but **not evaluated**
after its included README prohibited commercial use; see its separate report.

Method and subject split were committed in [protocol.md](protocol.md) before
selected sensor files were read and before any held-out predictions. Thresholds
are fixed, not fitted on either split. Back-mounted Axivity measurements do not
qualify handheld phone handling or arbitrary carry.

Python 3.10+ standard library only:

```sh
python experiments/activity-eligibility/acquire.py --cache /workspace/scratch/harth-activity-data
python -m unittest discover -s experiments/activity-eligibility -p 'test_*.py' -v
python experiments/activity-eligibility/replay.py --cache /workspace/scratch/harth-activity-data --split train --output /tmp/harth-train.json
python experiments/activity-eligibility/replay.py --cache /workspace/scratch/harth-activity-data --split test --output /tmp/harth-test.json
```

Acquisition fetches only S024–S027 at pinned author tag v1.2 and verifies
published Git blob hashes plus actual SHA-256. Combined CSV bytes are capped at
90 MB. No signup, model download or whole-repository checkout is required.
Raw CSVs remain outside Git; the runner produces derived aggregate JSON only.
Its source/hash/protocol metadata identifies the exact inputs and algorithm.

`ActivityEligibility.accept(event)` accepts an explicit g/gravity-including
source contract, timestamp/frame/clock/epoch, row index and acceleration XYZ.
It returns a snapshot every five samples, unknown immediately on failure, and
None between completed blocks. `estimate()` returns a defensive copy of the
current state. The parser strips source labels and the thigh sensor before
candidate input. Labels enter only the independent scorer.

Published timestamps retain their synchronized/resampled source meaning; no
native acquisition/receipt pairing or actual callback latency is fabricated.
The signal is magnitude-only and preserves unknowns; output heading/position
are always null. Periodic hand shaking or cycling can alias locomotion.
