# OpenVINS driver completion: functional checks passed, dependency gate failed

The separately authorized driver-only stage ran once from `d482769`, frozen
method `38bd8e6a825f640c7263cdee993c8e6025ed05a954689f79d921a97f6bbc3296`.
It genuinely compiled the original driver translation unit and linked its
executable, resolved its loader closure, passed six no-sensor construction
smokes and eight authored malformed-input rejects. **The overall stage failed**
because its final dependency admission rejected consumed link paths absent from
the selected pre-stage closure. The failed receipt remains immutable; there was
no retry, rebuild, native replay or public-data access.

## Actual execution and preserved budget

The explicit sole-CPU release used the existing Python 3.12.14 interpreter:

```sh
PYTHONDONTWRITEBYTECODE=1 /workspace/scratch/rgbd-odometry-venv/bin/python experiments/openvins-calibration/complete_driver_native.py --external /workspace/scratch/openvins-calibration-external --execute
```

Attempt `21f1d1b0-bd96-44e3-a2e7-55ff6c799d21` exited 1 after
120.37756206099584 seconds, within its inclusive 240-second allowance. The prior
1,388.4828875899839 seconds remain charged, giving 1,508.8604496509797 seconds
cumulative actual native-stage wall. Unused time does not authorize another
attempt. The original stage and separate 600-second continuation, their failed
cleanup flags and original source/publication snapshots remain unchanged.

| Actual process/check | Result | Child wall seconds |
| --- | --- | ---: |
| Exact two-command dry-run | exit 0; frozen commands match | 0.040570 |
| Original driver TU and executable link, one job | exit 0; two actual Ninja actions | 63.713282 |
| Actual `ldd` | exit 0; 187 resolved entries checked against existing canonical ELF pins | 0.044751 |
| Six original guessed-K no-sensor smokes | all exit 0 | 1.913284 combined |
| Eight authored native malformed-input cases | all expected exit 2 | 2.088093 whole batch |
| Saved final dependency query | exit 0 | 0.047014 |
| Final consumed-input admission | **failed: `Consumed input lacks a pre-stage pin`** | included above |

The six smokes construct the actual upstream manager/initializer with supplied
guessed-K priors and explicitly report `no_sensors_opened`. The eight rejects
exercise the real binary and preserve their actual generic rejection output;
they do not establish which internal branch rejected each case. Neither group
is a sensor estimator, calibration-recovery or accuracy trial. The earlier 14
authored Python source controls remain separate historical source evidence.

The new 603,632-byte driver object has SHA256
`156eb2dc7b903b22625cba122963c021eb70a1c87372838fb0f0148d87bd5ff9`.
The executable has SHA256
`7496a530618fc5093dc49045621a554e6a25b77f004307f1494cfafbb27aaab3`.
The library remains
`21b27f3e6e867eb103c0aeb555b7a6a06c50d9da21945a581f71e4d932213520`.
Starting guards verified all 35 cached objects and 36 cached action records;
the allowed build produced only the driver object and executable actions.
Independent actual compiled-closure confirmation is still pending.

The terminal receipt records `no_children_remaining=true`. A separate subsequent
process scan found zero live owned workers and no remaining members of the new
recorded process groups. The two earlier PID1 zombies remain historical facts;
their old failed cleanup flags were not rewritten. The whole CPU lease was
explicitly released before further metadata diagnosis.

## Exact dependency failure and evidence boundary

Read-only classification of the saved `post-deps.log` found 36 compile records,
two genuine link records and 33,509 dependency occurrences. The unchanged
validator admitted 33,337 through the selected pre-stage closure, 10 through
the original prefix branch and one actual new driver object. It rejected 161
raw input paths, all from the executable link. The first is
`/usr/lib/x86_64-linux-gnu/libz.so.1`.

All 161 paths currently resolve to 160 canonical ELF files listed in the already
frozen 205-file runtime manifest, `dependency-audit.json` SHA256
`3a414f6d820f3f852a0f4df85691ddba1a5a921e8344afc908defd5143f48021`.
The actual runner's preflight and final profile checks hash that runtime closure.
Its consumed-input validator has no separate approved-runtime branch, so those
raw link paths fail its narrower selected-closure/source/prefix admission.

This is a source/metadata diagnosis, not a successful post-hoc attestation. The
raw aliases and their component symlink chains were not in the selected
pre-stage closure. Current alias resolution does not retroactively establish
their historical identity. The original failed receipt will not be relabelled.
No compiler, loader, smoke, parser or public-row rerun is authorized by this
diagnosis. Any narrow subsequent audit method must preserve that distinction
and receive independent review before execution or new public-stage admission.

## Retained receipts, logs and next admission

The immutable external receipt is
`/workspace/scratch/openvins-calibration-external/driver-attempts/21f1d1b0-bd96-44e3-a2e7-55ff6c799d21/receipt.json`,
SHA256 `abb8cb086266ecb7d3e791c153d9664d967f2394bee8b96562b6ef0a23a2ce16`.
Sanitized source records under `experiments/openvins-calibration/results/` are:

- `driver-completion-actual-summary.json`: original receipt identity, failures,
  actual process/parser evidence and budget, with no binary or benchmark rows.
- `driver-completion-actual-log-manifest.json`: all 18 saved log hashes and sizes;
  the 3.1 MB dependency log and binaries remain external.
- `driver-completion-actual-build-log.txt`: the exact two-line successful build log.
- `driver-completion-actual-process-audit.json`: the separate zero-live scan.
- `driver-completion-actual-source-diagnosis.json`: every rejected raw path and
  its current canonical mapping, explicitly without historical alias attestation.

Dense's independent actual binary/closure/loader/parser/failure audit is pending.
No completed-closure attestation, six-run calibration replay, public sensor/image/
IMU/reference/ground-truth access, native phone result or physical-positioning
qualification follows. Native-qualified positions remain zero.
