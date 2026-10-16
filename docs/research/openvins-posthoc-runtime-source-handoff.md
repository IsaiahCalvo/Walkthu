# OpenVINS current-runtime metadata audit: reviewed source, execution held

The original driver stage remains **failed**. Attempt
`21f1d1b0-bd96-44e3-a2e7-55ff6c799d21` genuinely built the driver and passed
actual loader, six no-sensor smokes and eight authored rejects, then failed its
consumed-input gate. Its immutable receipt SHA256 is
`abb8cb086266ecb7d3e791c153d9664d967f2394bee8b96562b6ef0a23a2ce16`.
The charged whole stage is 120.37756206099584 seconds; cumulative native wall
remains 1508.8604496509797 seconds. No native retry or public data ran afterward.
The earlier failure report and its publication remain exact historical snapshots.

Independent actual audit `0b9b6505...` passed 1,126 source/metadata/object/log
checks while retaining that failure. All 161 rejected executable-link raw paths
currently resolve to 160 canonical files in the already frozen 205-file runtime
manifest. The original frozen wrapper checked canonical runtime hashes before
and after execution, supported by its exact recorded control flow. A dedicated
per-file original runtime ledger and historical raw-alias-chain identities are
absent. Current observations cannot reconstruct them.

The separate source-only method is frozen at `7b4bffe`,
`posthoc-runtime-freeze.json` SHA256
`2af9e0cbcc6dac47d4480966e88323f1955b8dfc3b945f8e5369099af092fdfb`.
It adds only executable-link current ELF64 ET_DYN/x86-64 paths whose canonical
path and bytes match the original runtime pins. Original selected-closure,
source, prefix and new-driver-object branches retain their mismatch checks;
compile/header/non-ELF/unlisted/mismatched inputs remain rejected.

Independent final source audit SHA256
`405d78195f85f03a3fd1b5cab85ef2ceb3434bc1f2aa088efe34789ea0b8e3f5`
passes 31 static checks, including eight small owned-file identities, with no
tests, entry imports, full closure hashes, native processes or public-data access.
It is copied at `results/independent-posthoc-final-source.json`. The initial
unexecuted method, initial source findings and resulting lifecycle amendment
remain preserved separately. All original 121 native-method files are unchanged.

The proposed stage is one-shot, including failed preflights, with a separate
120-second inclusive metadata cap and 20-second final-check reserve. It has no
compiler/loader/parser invocation. Orphan attempt directories, nonregular/symlink
or pending receipts, any prior metadata attempt and end-of-stage freeze drift
fail closed. The persisted timing is explicitly a lower bound: **both** that
receipt and the actual terminal stdout observation after every final durable
write are required for result admission. Late publication fails and retains a
failed correction. No outer watchdog or historical alias attestation is claimed.

The 12 authored controls and metadata entry are **unexecuted**. After a separate
explicit parent CPU release, the prepared commands from the isolated checkout are:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python -m unittest discover -s experiments/openvins-calibration -p 'test_posthoc_runtime.py' -v
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/openvins-calibration/attest_driver_metadata.py --external /workspace/scratch/openvins-calibration-external --execute
```

The interpreter is the existing pinned Python 3.12.14; no installation is needed.
The root application gate owns CPU. Source clearance grants neither command an
execution lease. Even a future passed metadata result needs independent result
audit and a separately bound runtime review before any public sensor/image/IMU/
reference rows. Public-stage admission remains false and native qualification zero.
