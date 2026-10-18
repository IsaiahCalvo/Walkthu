# Complete feature-only producer: implemented, runtime qualification pending

**SOURCE ONLY / UNRUN.** The complete-member acquisition gates previously passed
10 authored controls at commit69e8c31b. This new producer and its seven controls
have not run. No real Maggie/BBG acquisition, numeric source parse, matcher or
reference scoring ran in this source pass.

`produce_empirical_inventory.py` implements the stage between opaque feature
acquisition and BBG access. Its immutable loader checks and executes the same
three frozen detector/candidate/index source bodies already used by the existing
revisit baseline. It changes no threshold, DTW, grouping, pruning, index capacity,
cadence or informative-window rule. The source-derived match remains a provisional
sequence recurrence, never a location fix. NumPy/stdlib/native runtime closure and
complete source/tool guards need the separately reviewed execution owner.

The streaming parser requires the observed124-field Maggie schema and bounded
64KiB physical CSV lines. It numerically consumes only exact RM3100 source ns,
raw axes (failure checks), and supplied-author logged-calibrated axes. Every
co-resident estimated pose, GPS, radio and optical field remains unused text.
It reaches full EOF and compares the hash of the SAME parsed byte stream against
the complete acquisition receipt, without searching for valid replacement rows.
Malformed schemas/clocks fail the run. Duplicate/backward clocks and invalid
magnetic values reach the unchanged segmentation builder; zero/failed raw axes
cannot make nonzero logged-calibrated fields look like valid observations.

Integer ns is preserved exactly. `Fraction(ns,1000)` gives the unchanged engine's
microsecond cadence arithmetic an exact rational value, including sub-microsecond
source differences. Private inventory windows retain the original integer source
ns and a declared driver epoch-clock identity. No NTP shift, rounding, sorting,
radio-clock unwrap, optical interpolation or receipt-to-exposure substitution is
introduced. Clock error and historical acquisition semantics remain unbounded.

The legacy engine's default Window/Pair provenance says NCLT. This adapter replaces
Window metadata with an explicit supplied RM3100 profile before the unchanged
index sees it, and never exports or relies on the legacy Pair.source default.
Numeric window values/samples remain unchanged. Current author units/profile and
prior32-row scalar compatibility are declarations with restricted scope: historical
hardware/whole-record calibration and parameter-training independence remain
unknown. The producer never sets a qualified-relocation flag.

All emitted test2 training identities are frozen, including low-information
windows; only informative windows enter the unchanged bounded index. Before
any test3 window, the actual retained index is frozen. No query enrollment occurs.
Every emitted test3 candidate/ambiguous/no_match/low_information/unknown status
remains in the canonical inventory. Candidate anchors must identify exactly one
actual frozen training window; no closest-ID substitute is allowed. The2048
training/query cap fails the complete run rather than silently truncating it.
Raw row invalid/rate-limit/gap counts and source EOF status remain explicit.

The producer takes only a feature root, source receipt, fresh output directory,
reviewed producer hash, checked engine and caller resource guard; no reference
path/coordinates argument exists. Only exact fixed regular Maggie source filenames
are opened, with O_NOFOLLOW. Complete receipt guards/lengths/hashes/opaque state
are checked before numeric parsing. The canonical inventory and closed seal are
fsynced, then their directory fsynced, before any separate BBG phase can be admitted.
Output stays under/dev/shm. Failed partial outputs are preserved.

Producer SHA256: `bc89b69203ec9f683a2e8fb47da3599ffde34c65181d49d9fa7a5b0574a239a8`.
Seven-authored-control plan SHA256: `76421ab3783472b41c312062097909d5987406f4b2db6aa4dd1c75dda33e9778`.
The plan has null concurrent-other growth and refuses execution until a distinct
fresh root-approved runtime plan supplies it. Proposed bounded controls use the
already qualified `run_empirical_source_controls.py`:128MiB owner/child96MiB,
combined128MiB,10whole/7work/CPU0, no actual source/matcher/network. These controls
check fractional ns, nonfeature-field exclusion, duplicate order, failed raw
readings, complete hash/schema refusal, source metadata adaptation, and immutable
loader refusal before any changed source executes. They are not a real matcher
comparison or a replay.

Next executable sequence: admit these authored controls, separately acquire only
complete test2/test3 Maggie under a freshly frozen resource plan, then qualify a
bounded execution wrapper that loads the pinned unchanged engine and calls
`produce()` with the actual complete receipt and raw paths. That wrapper must
preserve failed outcomes, source/tool/NumPy pins, raw resource accounting, whole
Bash/known epochs/groups and the192MiB total external-output reservation. Only an
actual durable canonical inventory/seal may unlock a NEW reference-acquisition
plan. Unit/shared-frame/clock/reference-error qualifications are still separate;
metric labels, strict8m negatives, physical/population FPR remain unavailable.

Historical scope: earlier authorized schema investigation already expanded an
opaque bounded test2 BBG header prefix (compressed SHA e0cb52919ef72f96235fc986f6a3ba6b6b5c5169f339ec7481621c4f39979bb9).
No optical row values were parsed. That historical prefix remains quarantined
and is not an input to the producer. `optical_reference_accessed:false` means no
numeric optical/reference values were consumed by this evaluation; it cannot
mean no BBG byte was ever downloaded in prior schema work. The upcoming phase
is the first *complete* BBG acquisition for this evaluation and remains blocked
until the actual complete feature-only inventory is durably sealed. This does
not establish that all humans/prior external work were reference blind.

## Scoped-v2 source update, controls held

New producer SHA256`934a20d754c52b7e368b80ec340c0ca8fedc3da97d1589f358d6fec77abe2735`;
new seven-control v2 plan SHA256`c00fbf875e2f07ea9541672d8a68fd4e7419a6fd1d52e03e06b67d17b13f5066`.
The original v1 source/control plans and executed opaque-source receipts remain
historical evidence. This v2 source adds a required explicit reference-access
scope and keeps v1 validation compatibility for already-executed artifacts.
The seven new controls now include actual scoped-v2 seal acceptance and missing
scope refusal using only authored complete-receipt fixtures. Frozen baseline
source, primary logger/unit/clock source and the separate v2 scope protocol are
pinned. All seven are UNRUN and held until H7 camera runtime terminates and root
issues a fresh runtime admission; no control/producer execution ran here.

Source-only review also requires exact JSON value types in the scoped-v2 seal: numeric0 and null must not masquerade as explicit false. The existing seventh authored case challenges both; seven remain UNRUN.

The seal now explicitly identifies logical test2 prior-enrollment/test3 heldout
evaluation. It validates neither first-ever-walk accuracy nor online within-walk
learning, does not attest chronology across raw source epochs or cross-device
synchronization, and imposes no separate owner survey. Exact rational clock
arithmetic preserves values, rather than qualifying hardware clock agreement.
Numeric rules remain the unchanged pinned baseline before numeric optical access.
Metric unit/frame, parameter-training independence and physical FPR remain
unknown. Full raw streams must verify EOF/hash and every emitted query status
remains in the closed inventory; invalid raw rows remain separate counts.
