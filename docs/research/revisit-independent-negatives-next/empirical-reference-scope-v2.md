# Reference access scope for the complete feature evaluation

The new seal protocol is `uav-feature-only-before-reference-scoped-v2`.
Its `reference_access_scope` must declare all of these facts:

- This evaluation consumed no numeric optical/reference values before sealing.
- No complete BBG member was acquired for this evaluation before sealing.
- Earlier authorized schema work downloaded and expanded an opaque bounded BBG
  header prefix; that access is historical fact, not erased by a new evaluation.
- No numeric optical rows from that prefix were parsed, and the producer does
  not consume the prefix. Only fixed complete Maggie paths are accepted.
- Full reference blindness of the historical study is not established.

The legacy `optical_reference_accessed:false` field is retained for compatibility;
in v2 its scope is numeric-value access in this evaluation, as defined by the
required explicit scope object. It must never be described as proof that no BBG
byte was ever downloaded. V1 is retained for the prior already-executed controls
and opaque acquisition. It does not establish this expanded historical scope.

The schema prefix compressed SHA256 is
`e0cb52919ef72f96235fc986f6a3ba6b6b5c5169f339ec7481621c4f39979bb9`.
It remains external and quarantined, with no numeric use by the producer.
Declarations and body hashes are audit evidence, not physical attestation.

Current primary RM3100 source declares uT and integer driver epoch-ns. Logged
calibrated fields are a supplied-author profile, with only the earlier first32
scalar compatibility diagnostic completed. Full-record/hardware calibration,
parameter-training independence, residual clock error, and cross-flight metric
optical frame remain unknown. No location fix, metric label,8m negative or FPR
follows from a closed feature inventory or this scope declaration.

Test2 enrollment/test3 heldout is a logical prior-episode index experiment. It
does not validate first-ever-walk accuracy, online learning within the same walk,
or historical chronology across raw clock epochs. The dataset split does not
require a separate owner survey. Integer ns and exact rational clock arithmetic
retain declared logger epoch semantics, without attesting cross-device clock
synchronization, hardware identity or residual timing error. All emitted query
statuses, raw invalid/rate-limit counts and frozen numeric source/configuration
must seal before numeric optical reference access. Whole feature streams must
reach their exact EOF/hash; failed or empty outcomes cannot become usable tracking
evidence. A zero-query closed inventory remains zero-query evidence.
