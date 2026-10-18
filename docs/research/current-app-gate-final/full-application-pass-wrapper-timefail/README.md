# Actual full application PASS; extra wrapper timing FAIL

The unchanged `npm run verify:lint` passed at frozen local b8fc9a7d, tree
24da5c38216325cce57eabc0c95e41fb09117284. Equivalent connected-published remote
commit db6591c3 has the same exact tree with different commit metadata/history.

All 3,611 shared/web/mobile tests, 11 bundle-audit controls, full lint
(0 errors, 5 warnings), default workspace types, shared/Next production builds
and client bundle audit passed. The inner supervisor completed in 1508.829s.

The complete outer command **failed**, exit 1, whole Bash 1577.24s. Its full
source and original/copied dependency hash/stat/alias postcheck completed and
held, then violated its declared 30s budget at 51.2016s. Do not change this
historical result or infer a whole-wrapper pass from the successful npm result.

`outer-receipt.json` preserves the exact failure, timing and 1,321 resource
observations. `core-receipt.json` preserves the full application PASS.
`independent-whole-terminal.json` records actual outer exit/time and independent
absence checks for the previously captured Python/timeout/Bash epochs/groups.
All 336 known inner epochs and both known inner groups are absent too.

Peak sampled owned RSS was 2,984,538,112 bytes, conservative global memory
14,121,787,392 bytes, OOM counters all zero. Maximum observation gap was 52.294s;
these are best-effort samples, including a long postcheck gap. No phone/native
acquisition, hardware accuracy, production merge or publication is implied.

All generated outputs, caches, original bodies and independent copies remain
in place. No duplicate-input retirement occurred. A separately reviewed fresh
body audit and narrowly versioned retirement eligibility are the next steps;
the current retirement CLI correctly rejects the failed outer qualification.
