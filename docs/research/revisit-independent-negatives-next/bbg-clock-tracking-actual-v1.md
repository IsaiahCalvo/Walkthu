# Complete BBG receive-clock and tracking audit: actual result

The actual audit passed for both complete BBG sources. All 77 frozen training
windows and all 94 frozen query windows meet the unchanged whole-span receive
clock / reported tracking coverage rule. Both sides of both emitted magnetic
candidates have reported coverage. This makes the supplied reference usable for
this limited receipt/flag check; it does not establish candidate correctness or
physical localization accuracy.

The source rows total 27,777 for test2 and 26,673 for test3. Both parsed receipt
clock streams were strictly increasing, and every row reported valid tracking.
No rows were removed or replaced. The complete expanded source hashes, byte
lengths and EOF checks held on the same parsed streams. Query statuses remain
2 candidate, 4 ambiguous, 86 no-match and 2 low-information; no abstentions were
removed from the denominator. Clock/flag failures would have remained unknown.

Only `time_Since_Epoch_us` and `trackingValid` were converted. Position,
attitude, radio time, NTP, state and motor fields stayed unused text. The 100 ms
receipt bracket limit was declared before acquisition and did not change. Both
actual brackets were required unless an exact receipt existed; every actual row
across the full window span was checked for tracking loss and receipt gaps.
Neither the magnetic inventory nor its candidate associations were regenerated.

The author-reported epoch correspondence has unbounded residual synchronization
and exposure/receive error. Historical CSV unit mapping and cross-file
frame/transform remain unqualified. Valid tracking flags do not certify physical
pose accuracy. The logical test2 enrollment / test3 heldout split establishes
neither first-ever-walk accuracy nor online within-walk learning. Physical FPR,
strict 8 m negative labels and automatic correction permission remain null/false.

## Exact execution and evidence

Source HEAD at execution: `832b1b07`. The eleven authored controls passed first
under runtime plan
`4b262c1938997444de16cd2519bc67a52cc0c7924dd3ffb518ff3e532b223163`.
Full Bash was 1.23 s, supervisor 1.118354 s, combined peak RSS 32,944,128 B;
all guards held, OOM deltas were zero, and four recorded process epochs / three
groups were independently absent after return. The child reported 11 tests / OK.
The controls receipt and terminal identities are:

- Receipt: `d3e30e018c89ff64acbe43fdbbb42d3d8ab51945c78e7255feb37c7d0c290112`
- Terminal: `8a072f819d0f84f2a25794993e7fbf9a2e62d58fa0f80a219d26ff4985a51e61`

The actual clock/tracking-only runtime plan is
`1a88859d68b948625b9f5f4cef868f08e7b9279db65136e641c1eb01934d57e8`.
Its 43 exact source/tool/artifact pins held before, after and at final guard.
The reader / gate / owner identities are respectively:

- `340922efae6f96cf5112b5eb9a7394e5ddbec15c927acac4ffd5ded3f44b6530`
- `9c20d7ff6fa37c72305f2193426fd9f73e9d12bce519158dfbf53f2320d6c444`
- `f3f429cd1e1067ae0d6ccc719b3bc8da28698d80933173e30df8a46492a88f8d`

The exact timed command, from `/tmp/indoor-partial-policy`, was:

```sh
time -p timeout -k 2s 20s /opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12 -B -X pycache_prefix=/dev/shm/walkthu-empirical-clock-unused-pycache-20261018-a experiments/revisit-independent-negatives-next/run_bbg_tracking_clock_audit.py experiments/revisit-independent-negatives-next/bbg-clock-tracking-runtime-plan-v1.json 1a88859d68b948625b9f5f4cef868f08e7b9279db65136e641c1eb01934d57e8
```

The command exited zero. Full Bash was 1.53 s and the owner was 0.929969 s.
Peak RSS was 29,581,312 B, below the 128 MiB envelope. OOM deltas were zero.
Three recorded entry epochs / two groups were independently absent after return.
The live scan already found no matching processes, so no independent live
capture is claimed. The dedicated unused bytecode prefix remained absent.
Fresh accounting retained full `memory.stat` and raw `memory.current` separately;
the admission used anon + shmem + kernel + dirty + writeback + unevictable, own
128 MiB, output 1 MiB, other growth 512 MiB and inside reserve 1 GiB under strict
15 GiB. No cache reclamation was assumed. OS/stdlib/DSO closure is not attested.

- Receipt: `083fd11dd9c43c2f19494b3c234b926276de274ae80c638b7f43fa7dfe8bd6ff`
- Terminal: `dcad4ca1fa723cf194523b5a979f98a13b4850ecc3ea162ab6074c91c000bf90`
- Inventory: `ec728be557b933e9d9c2e283eaca9281606d840295e791ab307e03214f607fd0`
- test2 BBG: `c10455cea923bdf688e3de27417ee7749633fdf4f68b32a59b2a1447a51e0dab`
- test3 BBG: `9e99a5c0df69b3cd56c7d7a213b21dd3d9c74fe2264d41686a68c213cce7ee62`

Safe aggregate receipts are committed under
`results/bbg-clock-tracking-controls-v1/` and
`results/bbg-clock-tracking-actual-v1/`. Raw source bodies, source timestamps,
feature/candidate identities and coordinate values stay outside Git. Prior
failed producer attempts, original disabled plans, opaque prefix evidence and
all existing raw sources remain preserved. No lab, inbox, deployment, QR,
production, threshold, selection or training changes were made.

## Next executable task

Keep spatial candidate adjudication closed. First qualify whether the historical
test2/test3 recordings attest a shared rigid-body coordinate convention and
unchanged Optitrack world, beyond the current relay's optional transform and the
paper's metre-scale lab description. This is a source-evidence task, not a reason
to infer a transform from the two candidates or relabel native units. If no
historical attestation exists, preserve the unqualified chain. A later separately
declared supplied-reference diagnostic may report native point disagreement
conditionally, but must leave physical FPR and strict 8 m negatives null and
cannot open numeric position/attitude consumption without new root admission.
