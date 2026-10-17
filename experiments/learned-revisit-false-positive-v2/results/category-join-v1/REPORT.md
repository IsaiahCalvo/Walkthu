# All-query cached-category join

The new delayed-window decisions were sealed before the existing cached
benchmark categories were opened. The exact all-query join passed: 1,374 rows,
1,127 provided-reference negatives, 22 unknown-reference cases and 225 cases
not established as negative. No classifier, guard, DTW, magnetic processing or
reference-trajectory read was performed in this join.

Of the original 37 provided-reference-negative candidates, the old clique guard
withdrew 9 and retained 28. The new rule marks 3 of those retained candidates
contradicted under its same-pass direction assumption and 25 unconfirmed by the
first disjoint query. Zero are sequence-confirmed. The other two old retained
candidates, neither established as negative, are also unconfirmed.

This is vacuous suppression of every retained candidate on the development
cohort. It does not establish a useful detector, positive recall, independent
place evidence or a population false-positive rate. The authored ordered remote
alias still passes the rule. No automatic correction or physical qualification
is authorized.

All 30 old retained candidates require additional source time before their
delayed decision is available: minimum 8,119.959 ms, lower median 8,169.961 ms,
maximum 8,242.474 ms, no unknown delays. These are actual differences between
the later query's end and the original query's end, not compute latency and not
an immediate correction. No raw source timestamps or identities are published.

All six authored join controls passed. The actual join tool returned exit 0;
the owned observation took 0.389439 seconds under the separate 30-second whole
allowance. CPU 1 was used during the separately admitted ABBA job. The child was
reaped, its group absent, both sources and all six input hashes held, and shared
OOM counters remained zero. The result is a functional sealed-category join,
not a quiet-host timing benchmark.

Aggregate SHA256:
`52cfb56e96c679031cdc319aa0797eea9e701a66b38cd3a9607f11fd5670247f`.
All-query decision seal remains
`9ce2c5142e6500a380658e6bc6253180fac14ff0702db523ef2054c444dc2812`.
