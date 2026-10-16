# Actual focused viewer verification passes

**All10 cases passed** onNode22.23.3: the four real viewer smoke cases and six
portal lifecycle cases. Scoped ESLint for the portal leaf, new portal test and
smoke test also passed. Whole check59.348544s/120; both commands exited0, three
source pins stayed unchanged and no owned/adopted children remained. CPU0 was
explicitly released. No additional markers or retries ran.

Only the long page-link integration case used its explicit10,000ms allowance;
it completed in3312ms in this observation. The other three smoke cases retained
5000ms. Every action, assertion, scoped selector and inner find limit remained
unchanged from the reviewed source. This was not an original5s integration run,
so it must not be described as an original5s pass. Original failures and all
intermediate observations remain preserved in earlier artifacts.

The result validates these focused functional behaviors, including real page
linking while preserving the canvas, popup and view, and portal replacement/
removal/scope/unmount lifecycle. It is not a quiet latency benchmark, causal
performance comparison, full-repository gate or physical tracking qualification.
The JSON contains exact commands, version, test report, logs/hashes and cleanup.
