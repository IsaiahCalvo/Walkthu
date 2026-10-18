# Prospective v2 timing revision — UNRUN

The measured complete full-body postcheck took 51.2016s. V2 disposal must hash
each original and target during the complete pre-mutation inventory, repeat
both hashes immediately before each individual unlink, and rehash the original
afterward. Relative to a paired-body audit, approximately 2.5 times 51.2s is
128s before JSON serialization, repeated path/identity checks and up to 78,196
fsynced intent records. The unrun 120s v2 proposal underforecast that work.

The NEW prospective v2 disposal bound is therefore 240s complete, 220s work and
20s terminal reserve. Its original 512MiB Python bound, other128MiB, inside1GiB,
strict global15GiB/OOM/disk checks, 128MiB output cap and all exact-attempt/body/
alias/identity/protected-path/seal checks are unchanged. This is a finite
housekeeping allowance, not a change to positioning quality or a waiver of any
test. Authored controls remain30s; the separate new exact-body audit remains90s.

The historical v1 source, historical whole-wrapper failure, successful npm
result and earlier UNRUN proposal/plan remain intact. The affected v2 source
and future control/disposal plans must be pinned anew before a root GO. No
authored controls, fresh body audit or actual disposal has executed yet.
