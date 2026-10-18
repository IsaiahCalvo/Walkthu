# Complete BBG receive-clock and tracking audit: disabled preparation

The complete reference sources are now opaque, integrity-checked artifacts. The
next executable task measures whether their reported receive clocks and explicit
tracking bits can cover the already sealed feature windows. It does not read
numeric optical position or attitude, adjudicate the two magnetic candidates, or
establish physical accuracy/FPR.

`bbg_tracking_clock_audit.py` streams each complete source with the fixed 17-field
BBG schema and the source-bound SHA/EOF check. Only `time_Since_Epoch_us` and
`trackingValid` are converted. Every row remains represented, including invalid
tracking, unknown clocks and duplicate/backward clocks. No sorting, deletion,
stale-pose replacement, radio unwrap, NTP adjustment or interpolation is applied.
Any unknown/zero/nonincreasing receipt clock makes the episode's coverage unknown.
This conservative failure policy is declared before numeric reference access.

The unchanged 100 ms bracket threshold was declared in `empirical_reference.py`
before acquisition. Both real receipt brackets are required for each source
sample unless an exact receipt exists. Every receipt row across the whole window
must report valid tracking and no inter-row gap above 100 ms. A successful
coverage count means only reported receive-time coverage. The paper's Chrony
statement does not bound residual synchronization or optical exposure delay.

All 77 training windows and 94 query statuses remain in the fixed inventory. The
audit counts both-side usability for candidate associations; failure yields
unknown reference usability rather than a negative spatial label. The test2 to
test3 split remains a logical prior-enrollment/heldout experiment, not proof of
first-ever-walk accuracy, within-walk learning or chronology across raw epochs.
Metre units, historical common frame/transform, calibration independence and
physical false-positive labels remain unqualified.

The new metadata gate independently requires the exact six feature artifacts,
the passed complete source acquisition, its terminal proof, its exact executed
plan and the feature-first prefix. The gate does not promote an inventory seal
alone or a failed outer execution. Historical header-prefix access remains
disclosed and quarantined; no claim of a fully blind historical study is made.

Eleven authored controls are written but **UNRUN**. They use deliberately
nonnumeric pose/radio/NTP strings, cover complete-stream/schema/hash failures,
unknown/duplicate/backward clock preservation, tracking loss between magnetic
samples, missing brackets and long receipt gaps, all-status inventory retention,
failed/changed acquisition evidence, and disabled entry before source access.
No real numeric reference rows have been parsed by this preparation.

The disabled controls plan is
`bbg-clock-tracking-controls-disabled-plan-v1.json`, SHA-256
`ba3bea03d228fe0f64711a5025460f2afdbbb8043fe5b4adc0629533682d33a1`.
The proposed actual audit is separately disabled in
`bbg-clock-tracking-disabled-plan-v1.json`, SHA-256
`7c9f965120d283c35d5225e1e8704bd735b665cecd9742d1dac387fc0df78dc0`.
Both keep concurrent growth unset. Fresh root admission, exact enabled copies
and passed authored controls are required before any actual numeric clock/flag
consumption. The proposal is CPU 1, own AS/RSS 128 MiB, 15 s work/20 s whole,
1 MiB new output inside the existing 192 MiB raw reservation; this is a forecast,
not a completed result or guaranteed fit. OS/stdlib/DSO closure is not attested.

Preparation only hashed new small sources and existing safe evidence metadata,
reusing raw source identities from the passed acquisition receipts. Its observed
maximum RSS was 9,961,472 B. Next: run the eleven authored controls under a fresh
bounded plan, then separately authorize the exact tracking/clock-only audit.
