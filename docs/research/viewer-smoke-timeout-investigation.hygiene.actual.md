# Actual scoped smoke: one integration deadline remains

The revised original four smoke cases plus six real-RAF portal tests ran with
**Node22.23.3** at unchanged limits:9pass/1fail. All six portal cases, the notes
workflow, image-target case and tool/readonly/revision transition case passed.
The real page-link integration still hit its5000ms framework deadline
(reported5564ms). Scoped lint for all three changed test/product files passed.
Whole first check60.952058s/120, source pins unchanged, no owned children.

A justified link-only primitive phase trace then ran within the remaining lease,
without assertion, action or timeout changes:1fail/3skipped. Whole35.458849s,
cumulative96.410907s/120; smoke bytes restored and no owned children remained.
CPU1 was explicitly released to the parent/Physical lane afterward.

| Link-case boundary | Elapsed |
|---|---:|
| Render complete |1056ms|
| Pin available |1935ms|
| Double-click complete |2599ms|
| Overlay opened |3583ms|
| Connection picker opened |3822ms|
| Page chosen |3980ms|
| Review entered |4189ms|
| Pending connection added |4464ms|
| Manage clicked |5097ms|
| Navigated to Page2 |5459ms|
| Done returned |5764ms|
| Before session persistence wait |5815ms|
| After persistence wait |6661ms|

The global5s budget expires during a sequence of real working operations; the
trace shows no permanently stuck async gate. The session wait completes later,
and its marker appears outside test-labelled stdout after the framework timeout,
confirming async continuation can outlive that timeout. No reopen-complete marker
was observed, so the full workflow remains unverified. This is not a passing
replacement for the original failed case.

The source was functionally checked with shared memory/other scheduled jobs,
not a quiet latency benchmark. Unlike these runs, earlier provider-path commands
did not attest their Node version at execution; that path currently reports
v24.19.0. Their results remain valid within their recorded scope but are not
otherwise-controlled Node22 comparisons.

A bounded local allowance for this long integration workflow is a possible next
repair, after the parent reviews the measured boundaries; no budget was changed
in this lane. All assertions/actions remain, and genuine incomplete behavior
must still fail. No further markers, retries or product guesses were executed.
