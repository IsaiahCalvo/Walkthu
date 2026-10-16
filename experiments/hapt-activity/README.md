# HAPT acquisition audit — performance replay blocked

The source audit initially found CC BY 4.0 on UCI's current dataset page. Actual
archive inspection exposed a conflicting README v2.1 notice:

> Any commercial use is prohibited.

No HAPT sensor/classifier performance was run for Walkthu. Do not treat the
page-only rights finding as settled or import this data into training/evaluation
for the product. The original acquisition program records both notices and
`license_status: conflicting_commercial_use_terms`; it does not offer a bypass.
The licensed HARTH activity pilot is separately implemented in
`experiments/activity-eligibility`.

The authorized acquisition was capped at 90,000,000 compressed bytes, fetched
79,596,192 bytes, SHA-256
`4ac4ae064227c07045a99551876b54d204837e995e298b6488559e209b3deb09`.
All 133 ZIP members passed CRC. Only metadata, notices and label/split structure
were inspected. Native timestamp/pose evidence remains absent. See
`docs/research/hapt-activity-results.md` for the exact evidence.

The acquisition helper can verify an existing scratch cache:

```sh
python experiments/hapt-activity/acquire.py --cache /workspace/scratch/hapt-data
```

It downloads when the archive is absent; a repeat download is unnecessary when
the verified cache exists. Raw archives and measurements are excluded from Git.
