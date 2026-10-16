# HAPT acquisition exposed a conflicting commercial-use prohibition

The actual HAPT archive contradicts the permissive data-license wording on the
current UCI page. **No HAPT sensor replay, classifier training or performance
evaluation was run for Walkthu.** The prior site-only finding in
`dense-motion-source-audit.md` is superseded by this archive inspection.
No author was contacted; no fee, credential, service or subscription was used.

The [UCI dataset page](https://archive.ics.uci.edu/dataset/341/smartphone+based+recognition+of+human+activities+and+postural+transitions)
currently says CC BY 4.0. However, `README.txt`, version 2.1, inside the
[actual current ZIP](https://archive.ics.uci.edu/static/public/341/smartphone+based+recognition+of+human+activities+and+postural+transitions.zip)
ends its license section with:

> This dataset is distributed AS-IS and no responsibility implied or explicit can be addressed to the authors or their institutions for its use or misuse. Any commercial use is prohibited.

These are conflicting source terms; the experiment does not silently choose
the convenient wording or claim a resolution. Activity implementation continues
on HARTH's separately sourced CC BY 4.0 data, with a separately predeclared
protocol and no HAPT-derived thresholds or models.

The bounded anonymous acquisition executed successfully:

```sh
python experiments/hapt-activity/acquire.py --cache /workspace/scratch/hapt-data
```

| Artifact / check | Actual result |
| --- | --- |
| Compressed acquisition cap | 90,000,000 bytes |
| Observed archive length | 79,596,192 bytes |
| Observed archive SHA-256 | `4ac4ae064227c07045a99551876b54d204837e995e298b6488559e209b3deb09` |
| ZIP integrity | All 133 members passed CRC |
| Publisher checksum independently checked | None published/found; this is our observed content hash |
| README length | 7,975 bytes, Latin-1-compatible text |
| README SHA-256 | `76c9005ce568e84f5a12b3cda29a1d54846af41ab2c96d64999daae220963160` |
| Raw interval-label table | 1,214 rows; no sensor-performance result calculated |
| Label-table SHA-256 | `1949f448935cf0b5f914405b7111c65e7cdc0427ab517710a04ece7d7dec934e` |

The official derived-window training subject IDs are
`1,3,5,6,7,8,11,14,15,16,17,19,21,22,23,25,26,27,28,29,30`; test IDs are
`2,4,9,10,12,13,18,20,24`. Their files are disjoint, SHA-256 respectively
`9293a09bf1581c2f04a87b793fd551fce60e862bdd97f4932326fab039ae87da` and
`47bcff1a4710fbbce70f31e672a978129bd23d88b3751ced18e4718c9e07a29b`.
This verifies metadata structure, not permission to run a product benchmark.

The README confirms 50 Hz, g acceleration including gravitational/body motion
components and rad/s angular velocity. Its start/end label text still does not
explicitly settle indexing conventions. No timestamp/source-clock mapping or
pose can be inferred from sample indices. No further qualification work on this
restricted source was performed.

The acquisition manifest now preserves `publisher_page_license`, the exact
`archive_notice`, and `license_status: conflicting_commercial_use_terms`.
Raw data and the complete source documents stay in scratch storage, outside
Git. The helper/notice audit uses standard-library Python only; documentation
and code diff checks passed. No app, backend, phone lab or root runner changed.
