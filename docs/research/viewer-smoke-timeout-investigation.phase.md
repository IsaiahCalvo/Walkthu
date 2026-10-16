# Actual first-case phase observation

The separately authorized, first-case-only diagnostic **passed** at the original
5000ms test limit and5000ms inner pin limit:1pass/3skipped,3897ms case duration.
Whole run26.244684s/90, actual command exit0; no owned/adopted children remained.
The marker-only temporary patch was restored to original smoke bytes afterward.
It added primitive phase logs only, with zero deleted lines/assertion changes.

| Observed boundary | Elapsed from case entry |
|---|---:|
| Initial viewer rendered |922ms|
| Before first pin role query |978ms|
| Pin available |2548ms|
| Double-click dispatched |2879ms|
| Popup available |2993ms|
| Add-notes query/click begins |2995ms|
| Notes click completes |3700ms|
| Editor available |3827ms|
| Change dispatched |3857ms|
| Value wait complete |3869ms|
| Listener cleanup reached |3874ms|

The first broad role lookup took~1570ms, while Add-notes query plus click/render
took~706ms; initial render took~920ms. These dominate this successful observation.
There is no demonstrated permanently unresolved mock or async gate. This run
shared CPU1 with parent DB/native work and was comparably contended, not quiet.
It neither reproduces the prior failure nor proves a sole cause. The earlier
10-case actual result remains7pass/3fail (portal6pass, smoke1pass/3original-limit
timeouts), with scoped lint pass,111.523872s/120.

A useful next test-hygiene change, after the main freeze ends, is to scope role
queries to the real page/popup and always remove the notes listener in finally.
The current listener is removed only on the successful final line, so a timeout
can leave it registered; this is not proven to cause the initial timeout.
Preserve original limits and all functional assertions. Do not change product
behavior or budgets merely because of this one successful timing observation.
The JSON retains exact source hashes, direct command, marker diff, logs and
original-byte restoration evidence.
