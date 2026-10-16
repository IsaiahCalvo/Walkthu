# Fixed frequency-axis comparison protocol

Declared before running the new method on the existing public recordings.
Candidate-specific constants and synthetic criteria are recorded separately in
`../carry-heading/frequency-axis-protocol.md`, also committed before real replay.
This is an exploratory engineering experiment on already inspected recordings,
not a held-out benchmark or independent confirmatory study.

## Inputs and comparisons

- Same verified organizer ZIP and scoring03/scoring04 sensor members as the
  committed PCA baseline. No reference CSV, coordinates or future observations.
- Same source-profile hash, explicit conditional logger transform and default
  strict unavailable state. No reclassification as a physically qualified frame.
- Run unchanged PCA and the fixed frequency candidate on identical event order,
  adapter outputs, reset boundaries and observed-sample query times (>=250ms
  apart). Different candidate window lengths are disclosed, not normalized away.
- Require the unchanged PCA aggregate output to equal its committed baseline
  exactly. Failure stops publication of a comparison result.
- Report availability counts/fractions and rejection reasons for each method;
  joint/one-sided availability and antipodal disagreement when both output.
  Also report candidate frequency diagnostics at available queries. No route,
  raw vectors, source timestamps, radio IDs or coordinates are persisted.
- Do not sweep parameters or relax gates after examining public results. Keep
  synthetic hand-motion and sign ambiguity as explicit counterexamples even if
  availability improves. Any later change requires another disclosed experiment.

## Interpretation and falsification

Output count is not heading correctness. A coherent in-band hand motion can
produce the same acceleration axis as walking. Opposite signs remain unresolved;
frequency alone does not establish walking activity. Method agreement is not
independent ground truth. Low availability falsifies usefulness under the tested
settings; high availability alone cannot establish it. Neither method supplies
signed walking heading, physical position or metric plan registration.

Before real replay, exercise causal prefix equivalence, future receipt/acquisition,
gaps, epoch/frame changes, malformed/overflow values, in-band isotropic motion,
out-of-band signals and hand-motion aliasing. Save the evaluated source commit,
protocol hashes, exact commands, dataset hashes and actual check outcomes.
