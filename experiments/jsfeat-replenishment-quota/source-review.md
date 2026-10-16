# Long-walk source investigation and prepared quota variant

Prior80 top-up is already an exact match for the requested deferred-detection
mechanism. `jsfeat-replenishment/tracker.mjs` SHA
06efa027895ba5ff1a2d0745c954a4455ac864864f200592317529f080a62dcb
calls original accept, returns current output unchanged, and appends only future
FAST20 points up to80. Its protocol has no quota option or60-pool variant.
`results/replay.json` SHA
fb840365724665befc60ee5c66b492d73b7afd86696dddf4f99e868515da72dc
and metadata summary SHA
efb404f4322874a92673f5ec0a386f0fea45086bd3ef84477dd1d528270942f0
preserve1,148/1,201 observed packets,156 supported outputs, sticky loss at158;
the unchanged baseline had1,122 observed and the same156 support. More flow
packets did not establish sustained backend health. Empty/frozen stayed unsupported.

Concrete source interaction: original tracker uses previous.points for all LK
inputs and retainedRatio=tracks.length/points.length. The old wrapper immediately
adds unvalidated detections to that denominator. A hypothetical31 passing old
tracks plus49 failing additions becomes31/80<.5 and clears the whole pool;
baseline31/31 passes. This is not a proven cause of public ordinal158. Current
support count and bbox alone do not establish graph maturity or geometric truth.

Root authorized a distinct mechanical quota derived from original gates:
60=30/.5. The NEW opt-in class now reuses the old helper and caps additions at60
after successful original tracked packets. Initial80 seeds, current output,
FB/error/ratio thresholds, old coordinates, adapter and backend are unchanged.
This limits addition-induced dilution when>=30 old tracks survive; it does not
keep a failed pool alive, prevent all occlusion losses, prove accuracy or add
production opt-in wiring. Its authored31-point translated/occluded fixture
checks pixel bbox>=.05 but explicitly makes no LMDB/8-by3 eligibility claim.

All newly authored controls are **UNRUN** at this checkpoint, per active all-CPU
APK ownership. No raw public image/feature/pose/reference records were opened.
No code was imported/executed, no benchmark/test/build or asset materialization
ran, and no production source or existing result changed. Both canonical
tracker and default app pipeline remain byte-identical. Tests must actually
pass before a public comparison or any product opt-in is considered.

Next executable: run the fixed authored quota and original replenishment tests
after CPU release; preserve failures. If they pass, JS can predeclare an isolated
long known-regression comparison after its frozen184 public run finishes. The
new quota must still earn actual shared IDs and mature backend graph support;
source-only counterexamples and the old80 negative cannot substitute for that.
