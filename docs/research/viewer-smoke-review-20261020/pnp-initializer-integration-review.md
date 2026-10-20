# Canonical supported-initializer PnP source review

Reviewed the pending canonical changes in `/tmp/walkthu-mvp-results-20261020` without edits or execution. No blocking source finding. Exact reviewed PnP SHA-256: `134e0016431dc6585bb05b417aff851f857ac379d54c6c9300d8f2a27249a22a`; refinement-test SHA-256: `c3a08f6e5e7516b4a726fdd8c6b5d66bc638c1edb7c2bbab8c65636335e9567a`. These identify reviewed bodies, independent of the parent's later commits.

In `experiments/ordinal-monocular-tracking-v2/pnp.mjs`, the diff changes the protocol to explicit v4 supported-initializer refinement (line 5), removes only the initializer's 0.7 ratio branch (139), and updates its explanatory comment. The initializer still requires at least 24 inliers; all numerical constants, 128 RANSAC trials (132–138), winner selection and six-point hypotheses are unchanged.

The winning RANSAC pose and its actual consensus initialize the original refiner (142); lack of convergence still rejects (144). The final hypothesis is evaluated against the original unfiltered `pairs` (145), and both minimum 24 support and the 0.7 ratio use `pairs.length` (146). Inlier image/world spread gates remain (147–150), as do determinant and gauge limits (151). The unchanged scorer retains positive-depth, finite-point/gauge and 2-pixel membership requirements (13–16 and 60–62). The LM convergence, damping, step and iteration limits (88–111) are unchanged. There is no new fallback, second fit, relaxed final denominator, retained-pose authority or injected answer.

The added canonical refinement control (66–79) uses actual geometry with 24 mismatches, requires a >=24-but-below-ratio initial subset and genuine converged refinement, then requires below-ratio full-cohort final support and explicit `pnp-current-support` rejection with no pose. It therefore exercises the admission/authority distinction. The version assertion now names v4.

This review does not claim the parent's pending test run passed or establish browser-derived/runtime parity. Browser promotion still needs its exact frozen-source derivation, processing identity/provenance update and runtime source review.
