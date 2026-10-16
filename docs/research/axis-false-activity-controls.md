# Frozen axis controls: periodicity still does not prove walking

October 15, 2026 (America/New_York; execution October 16 UTC).

The fixed frequency method can produce an axis on authored no-walking colored
noise, handling transients, chirps and aliased high-frequency signals. This does
not make those acceleration axes incorrect. It establishes why their presence
must not be promoted into walking activity, signed heading or position. No
production gate or estimator threshold was retuned after these controls.

## Declaration and actual execution

The [matrix protocol](../../experiments/axis-controls/protocol.md) was committed
in `ba1ff0a` before runner implementation or execution. Runner/unit source was
committed in `4aebadf`; source hashes and exact execution records are in
`experiments/axis-controls/validation.json`. The PCA/frequency/qualification
files are byte-identical to parent feature source `7aa4842`.

Twenty deterministic controls and four families of 100 fixed seeds ran for
12 seconds each. Two methods receive identical packets per trial, with perfect
conditional synthetic world/gravity inputs. No phone, real recording, labels
from a public dataset or physical coordinate input was read. The new runner is
a runnable falsification/qualification tool, not an app tracking pipeline.

Queries occur only at observed times at least 250ms apart. Normal 50Hz trials
have 47 total queries and 31 queries at source time >=4s. The 10Hz pair has
41/27. All warmup/unknown/rejected counts remain in the full output; the tables
below separately use the fully elapsed-window subset. These overlapping queries
are correlated and are not continuous-time tracking coverage. PCA/frequency
retain different two/four-second windows and energy definitions.

## Deterministic controls

| Authored signal | PCA axes / elapsed-window queries | Frequency axes / queries |
| --- | ---: | ---: |
| Zero / constant bias | 0/31 each | 0/31 each |
| Affine drift | 31/31 | 0/31 |
| Nominal 2Hz linear signal | 31/31 | 31/31 |
| Byte-identical stationary hand signal | 31/31 | 31/31 |
| Circular 2Hz motion | 0/31 | 0/31 |
| Elliptical 2Hz handling | 31/31 | 31/31 |
| Slow 0.25Hz sway | 31/31 | 0/31 |
| Pure 6Hz or 8Hz sampled at 50Hz | 31/31 each | 0/31 each |
| 48Hz sampled at 50Hz | 31/31 | 31/31 (selected 2Hz) |
| 2Hz reference sampled at 10Hz | 27/27 | 27/27 |
| 8Hz sampled at 10Hz | 27/27 | 27/27 (selected 2Hz) |
| 48Hz with declared ±3ms jitter at 50Hz | 31/31 | 31/31 |
| 2Hz with the same jitter | 31/31 | 31/31 |
| DC step at six seconds | 7/31 | 8/31 (selected 1Hz) |
| 200ms rectangular handling pulse | 8/31 | 0/31 |
| One-sample handling impulse | 7/31 | 0/31 |
| Damped 2Hz handling ring | 15/31 | 10/31 |
| Handling chirp from 0.5 to 4Hz | 31/31 | 31/31 |

The mathematical alias identity is independent of either implementation:
`sin(2π(Fs-2)n/Fs) = -sin(2π·2n/Fs)`. Both alias/reference pairs have the same
query availability and maximum antipodal output difference about `1.11e-16`
radians. Their maximum opposite-sample errors are below `4.3e-13 m/s²` over
the declared 12 seconds. An unoriented method cannot distinguish these ideal
sampled inputs. This assumes point sampling without analog anti-alias filtering;
it does **not** prove a real phone exposes 48Hz motion as 2Hz. The particular
alternating jitter also leaves axis output available, not a general timing claim.

The known DC-step leakage now recurs across several causal query windows rather
than just one endpoint. The chirp and damped ring are additional fixed handling
controls, not human-motion recordings. Rejections on the pulse or pure 6Hz do
not establish general resistance to handling or aliasing.

## Fixed noise families

Each family uses seeds 0..99, 50Hz, standard deviations specified in the protocol.
Colored noise is stationary AR(1), rho=0.95. Sample zero is the stationary random
initialization; subsequent samples use scaled innovations. Each seed generates
one packet list reused by both methods. Different families reuse the same
Gaussian innovations for a seed and therefore form paired/correlated controls.

| Family | PCA axis queries / 3,100 | Frequency axis queries / 3,100 | Frequency seeds with any axis / 100 |
| --- | ---: | ---: | ---: |
| White isotropic | 0 | 131 | 44 |
| White anisotropic | 3,100 | 211 | 55 |
| Colored isotropic | 52 | 1,097 | 99 |
| Colored anisotropic | 3,099 | 1,796 | 100 |

Frequency per-seed median availability is 0%, 3.226%, 33.871% and 61.290%,
respectively. Per-seed min/max, all-query warmup denominators, selected-frequency
counts, rejection reasons and maximum adjacent available-query run are retained
for all 420 trials in the result artifact.

These are authored Gaussian processes, not fitted noise spectra from a phone.
In particular the colored-isotropic output does not estimate a real-world
35.4% false-positive rate. Narrow-band polarization from one finite random
window can be directional even when the generating process is isotropic. None
of these counts is walking accuracy or independent trial evidence about people.

## Checks, reproducibility and limits

**237 focused checks pass**: 21 device-contract Node tests and 216 Python tests,
including 11 new control-runner checks. All 12 aggregate gates pass, including
the 420-case matrix, existing authored carry/axis fixtures, synthetic replay and
500 existing toy fusion runs. Two full matrix invocations are byte-identical:
SHA256 `563f4e218d71e43dc088ab1f89c019128a1aa82e1824c2ec8c6094e9a971aad4`.
No generated timestamp or output path enters this deterministic result.

Exact commands, Python version, input/source/output hashes, aggregate logs and
the independently reviewed alias/denominator checks are retained with validation.
The two opposite-label periodic controls have identical packet hashes and
candidate outputs. Causal prefix outputs remain unchanged after future
transients; all query results keep walking heading and position null.

This isolated Python/docs worktree has no installed JavaScript dependencies and
changes no app code. Application/browser/physical-device checks were not rerun;
the prior 53 UI checks and incomplete full-app PostgreSQL verification remain
historical. Existing public-recording replays were not rerun because candidates
and adapters did not change. No private inbox/trace, customer plan, QR or phone
deployment was accessed or modified.

## Next executable implementation

The [primary-source HAPT audit](dense-motion-source-audit.md) identifies a free
CC BY 4.0 activity dataset with dense video-derived activity intervals. Its
nominal-index raw data have no world attitude or captured native timestamps.
Download its approximately 79.6MB archive with an explicit cap, verify ZIP CRC
and record the observed SHA256 (no publisher digest was found), then inspect
README/units/labels and official subject partitions. Build an original causal,
rotation-invariant **activity eligibility** replay, with scorer labels excluded
from candidate state, explicit boundary unknowns and held-out subjects. Freeze
the method before test execution; report transitions, lag, support and unknowns.

HAPT is waist-mounted. It can test static postures and nonwalking transitions,
not arbitrary hand motion, signed walking direction or positioning. Preserve
these authored handling counterexamples and keep the carry/heading/position
states unknown without independent supporting evidence. A source-qualified
native/VIO/radio provider, explicit user recovery and actual-viewer integration
remain parallel paths toward a useful tracking pipeline, not excluded signals.
