# PnP with source-geometric covariance preflight

Source only; 34 controls are unrun. Original `8d927d77`/`ea12c68c` and its actual
27-control failure `81927338` remain unchanged: 26 passed; the collinear negative
threw `svd-nonorthogonal` from the early 3x3 covariance factorization. It never
accepted a false pose. This separate namespace does not rewrite that failure.

The original 27 action bodies, fixtures and 12-column SVD adapter are byte-exact
copies. `derivation.json` reverses the precise PnP changes to the original bytes:
one new import, explicit version identity, a pre-SVD geometric predicate, and
its bounded diagnostic. Tracker differs only by explicit session version.
The bootstrap/v2 SVD validator, full square U, full V and complete reconstruction
checks remain at 1e-4. No numerical exception is caught as geometry.

The predicate computes the actual centered source 3D covariance C. A zero trace
abstains with an undefined normalized determinant. Otherwise it tests
`det(C / trace(C)) <= 64 * Number.EPSILON` before SVD. This is a conservative
machine-scale degeneracy check, not an exact rank, uncertainty or physical
covariance claim. Nonfinite arithmetic and a substantially negative determinant
remain errors. Positive preflight never establishes valid shape or pose: every
existing SVD, singular-value ratio, RANSAC, reprojection, cheirality, conditioning,
lineage, refinement and convergence gate still applies.

Why this is not a relaxation of the shape policy: if the existing eigenvalue
ratio requirement `lambda_min/lambda_max >= r = 1e-3` holds, both smaller
eigenvalues are at least `r * lambda_max` and trace is at most
`3 * lambda_max`. Thus normalized determinant is at least `r^2 / 27`, above
3.7e-8. The new binary64 floor is about 1.42e-14, over six orders smaller. It
abstains on geometry already far below the unchanged shape requirement; it does
not promote a rank-deficient fit or hide a failed factorization on other inputs.

Seven additional authored methods cover zero extent, transformed rank one,
rotated planar support, both sides of the declared machine-scale determinant
boundary, both sides of the original shape-ratio boundary, valid rotated /
translated / rescaled nonplanar clouds, and malformed/nonfinite/overflow data.
The original negative and all positive trajectories are unchanged. These tests
have not executed; source algebra and reversibility do not imply a numerical
pass. A fresh owned runner/lease and an explicitly rebound independent PnP
comparison are required next. No public replay, map extension, phone mounting,
physical up, floor, metres, walking heading or steady tracking is qualified.
