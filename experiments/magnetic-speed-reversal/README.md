# Bounded causal speed/reversal magnetic candidates

Research code, **not an indoor-position provider**. It learns during the current
walk without a separate survey and queries only eligible past observations.
The frozen [protocol](protocol.md) declares thresholds, limits, independent
scoring boundary, complete-public-replay budget and fixed fallback in advance.

Python 3.12+, standard library only. No package installation or billed service.

```sh
python -m unittest discover -s experiments/magnetic-speed-reversal -p 'test_*.py' -v
python -m unittest discover -s experiments/magnetic-revisit -p 'test_*.py' -v
python experiments/magnetic-speed-reversal/replay.py \
  --ipin /absolute/path/to/verified-full.zip \
  --output /tmp/walkthu-magnetic-speed-reversal.json
```

The replay checks archive SHA256 before any worker. Each paired worker has a
120-second wall limit; a timeout/failure is retained, then both methods use the
predeclared first 600 receipt seconds if needed. Output contains only derived
counts/checksums, not magnetic windows, radio identifiers or coordinates. No
raw data belongs in Git. `--worker-trial` is an internal worker boundary and
assumes its parent already verified the archive.

The original baseline is imported unchanged, including segmentation and weak
signal/invalid clock gates. DTW takes a monotonic endpoint-aligned minimum-sum
path inside a four-sample band; its displayed RMS normalizes that chosen path.
No claim is made that this is a minimum-average-cost path or arbitrary-speed
invariance. Both directions are tested; reverse recurrence anchors the exact
old START event. Optional radio uses context captured at that event, never
old-end or future observations. Radio agreement cannot independently prove place.

Distinct places can produce identical magnetic and radio observations. An
explicit authored regression preserves this false match and labels its outcome
using separate synthetic truth. Thus recurrence cannot automatically update a
position/floor, even if software controls pass. Public sparse truth remains
unknown when either candidate anchor lacks a nearby independent endpoint.

Original new code here is MIT; existing imported code retains its own license.
IPIN 2025 Track 3 data remain CC BY 4.0, Joaquín Torres-Sospedra et al.,
DOI [10.5281/zenodo.17087349](https://doi.org/10.5281/zenodo.17087349).
No raw source dataset is redistributed here.

Bounds apply to the candidate index and sample/window context FIFOs, not the
whole offline replay: it materializes input events and decision identities. The
reused baseline radio helper prunes IDs on magnetic snapshots; Wi-Fi-only gaps
can retain older IDs. A production adapter needs separate explicit radio
capacity and unknown-on-overflow semantics before any streaming-memory claim.
