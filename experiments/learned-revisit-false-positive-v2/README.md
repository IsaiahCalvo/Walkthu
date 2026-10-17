# Delayed disjoint-window revisit falsifier v2

This is a prospective development falsifier of the saved original magnetic
classifier, using metadata already sealed before the old reference-label join.
It cannot certify a place, authorize a correction, or estimate population FPR.
The old 1,374-query/171-enrollment cohort contains 40 candidates; the old overlap
clique guard withdrew 10. Of the 37 candidates later labelled negative under the
saved provided-reference benchmark, 9 were withdrawn and 28 remained. These
numbers motivate this hypothesis; they are not independent validation data.

For each original candidate retained by the old clique guard, choose the FIRST
later query whose CLOSED source interval is disjoint. Choose from ALL original
statuses. An intervening missing interval makes the result unknown; an
abstaining first disjoint query is not skipped. Both candidates must retain their
independently sealed old clique result, have the same original direction, and
refer to disjoint enrollment windows ordered in that direction. Existing
withdrawals and all original abstentions remain explicit. No original candidate,
score, training enrollment, threshold or matcher is changed.

The direction/order assumption describes continued motion along one pass. Turns,
speed changes and carry changes can defeat it. Its falsifiers are overlapping
query windows, inverse direction and reuse of the same enrollment span. The
authored controls deliberately include an ordered REMOTE magnetic alias that
still confirms: two consistent hypotheses are not independent sensor evidence
and do not identify a physical place. Current clique retention is a prerequisite,
not a new independent confirmation. No reference, trajectory, raw magnetic,
image, model, DTW, retracing or optimization input is accepted.

Publication is causal: a paired result becomes available at the LATER query's
END, with the extra source-clock delay retained. `as_of` hides future support.
There is no immediate repair of the first candidate. End-of-cohort, missing-time,
missing-disjoint-follow-up and noncandidate rows remain in the full denominator.
All decisions and the completion seal must be saved before a separately reviewed
join to the ALREADY sealed per-query benchmark categories. Reference categories
cannot enter selection. Even a later reduction in benchmark negatives is only
same-set development evidence, not held-out false-positive performance.

`plan.json` is UNRELEASED. Root must separately release the 64 MiB authored
controls (30 s whole) and then the 128 MiB saved-metadata stage (60 s whole,
50 s worker). Neither has run. The worker is child-free, has 128 MiB RLIMIT_AS,
8 MiB per-file/16 MiB output bounds, and reads only the five exact pinned metadata
inputs. It reconciles every old decision to the original ordered prediction,
joins prior worker/owner/tool evidence, verifies source/input bodies before and
after, and seals all 1,374 new decisions. An external owned supervisor must cover
Python/guard import, cleanup, publication, actual tool exit and resource checks;
the inner receipt alone does not prove completion or resource admission. The
source plan pins this interpreter but does not create a runtime lease. Raw query
IDs and source timestamps stay external; publish only counts and hashes.

All files are MIT licensed. Original classifier and clique guard source are
unchanged; no old numerical result is relabelled as a new v2 execution.
