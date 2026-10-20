# Read-only descriptor-recovery preparation audit

Run `taskset -c 1 python3 audit.py NEW_EXTERNAL_OUTPUT` from this directory.
The script checks the original historical plan identity, 601 cached image
bodies, four sealed feature journals, calibration and frontend plan. It pins
12 exact current source/evidence bodies before and after the audit and records
which copied historical PnP bodies differ from current canonical v4.

It never decodes pixels or runs an estimator. Historical descriptor counts are
explicitly labelled as historical. Raw images, points, clocks and descriptor
bytes stay outside Git. Its safe result distinguishes cache availability,
current source interfaces and missing old raw recovery outputs.

The actionable next experiment and evidence limits are documented in
`docs/research/recovery-support-diagnostic-20261020/README.md`. This MIT audit
does not change the original extractor, matcher, recovery owner or app.
