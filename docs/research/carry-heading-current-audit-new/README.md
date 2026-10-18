# Withdraw translation after a validated active-source order failure

Source base: `05dfc9ada8e7a72315cbbbbd6fb2856e31002b52`. Actual qualification at
`07aa2ff2` reproduced the precise old-panel regression (inner exit 1 / expected
outer exit 0, full Bash 9.585 s), passed all 25 fixed-panel cases (21.566 s), and
passed scoped two-file lint (12.214 s). The exact plan, raw authored test logs and
receipts are preserved in [results/actual-v1](results/actual-v1).

The panel previously forwarded only accepted events to the translation helper.
That hid validated duplicate/backward source-clock rejections from the helper's
own continuity guard. An existing arrow could remain visible, and subsequent
increasing samples could bridge the rejected source interval. A mapped prediction
target can also regress while its raw source value increases; merely observing
that inadmissible packet would not necessarily trigger the helper's raw-clock
guard and must not be used to derive a direction.

The panel now recognizes only the engine's two validated provider-order reasons:
`nonincreasing-provider-source-time` and `nonincreasing-predicted-target-time`.
When the rejected packet matches the last admitted active provider/frame/clock
context, it withdraws that arrow and records a presentation block for that context.
No rejected packet is fed into the translation estimator. Fixes and tracking
controls cannot clear the block. Accepted positions in a genuinely changed
clock/frame context reseed the unchanged helper normally.

Only one active context and one blocked context are retained, consistent with
the existing one-source translation helper's scope. Context IDs retain exact
provider/frame/clock identity and use the helper's existing 256-character ID
bound. The two references use bounded memory; this is not an all-history retired
frame registry. Foreign-provider rejections and other rejected malformed or
duplicate events do not arbitrarily erase a valid current arrow.

The engine deliberately preserves its most recent valid position after an order
rejection, as documented by its existing nanosecond-order test. This change does
not alter that position/registration policy, touch engine/helper code, renew
endpoint age or provenance, change a timing/geometry/physics threshold, or infer
physical up, walking direction, floor, accuracy or device carry alignment.

Seven new authored integration cases use the actual shared engine and mounted
panel, alongside all 18 existing cases (actual focused total 25 passing):

- Immediate withdrawal after raw source rollback, still blocked after increasing
  samples, a manual fix, pause/resume and complete same-context re-registration.
- Mapped-target rollback with an advancing raw clock, with no estimator observation
  of the inadmissible packet and no later same-context arrow.
- A foreign-provider order failure leaves the active source's arrow intact.
- Rejected duplicate identity and malformed clock envelope leave it intact.
- Changed clock epoch and changed frame epoch each require fresh positions/fixes
  and can then produce a newly registered conditional movement vector.

All 1,523 declared source/tool pins held before and after every actual phase;
observed process epochs/groups were absent and OOM deltas zero. Peak sampled
combined RSS was 463,437,824 bytes for RED, 464,932,864 bytes for GREEN and
379,744,256 bytes for lint. Sampling is best effort, not continuous resource
attestation. Preparation passed in 1.858 s full Bash and copied 12,843,257 source
bytes; its self peak RSS was measured but combined Git-child peak was not.

The qualified focused runner pattern is reused with explicit old-panel source
replacement for the specific RED, followed by all 25 fixed-panel cases and scoped
two-file lint. The RED assertion has a unique explicit message, so an earlier
setup/import error cannot qualify. Preparation prospectively uses 128 MiB/20 s;
focused tests 768 MiB/25 s work/40 s whole, lint 512 MiB with the same timing;
CPU 0, an explicitly frozen other-lane reservation and the 1 GiB floor inside the
strict 15 GiB engineering bound are retained. Exact Node/tool and declared source
bodies, ancestor configs and new dependency aliases are frozen before execution.
No full installed dependency rehash or new installation is claimed. Final
integrated types and unchanged application verification remain separate root tasks.

The native adapter already emits independent loss on source rollback. The WebXR
adapter emits ordinary tracking poses without an equivalent rollback-loss path;
the panel boundary therefore matters independently of native checks. Current
browser ordinal gauge positioning remains separate and conditional: H7's six
confirmable samples did not establish accepted three-fix registration, later
projection, physical scale/up or phone walking-heading accuracy. These focused
checks used no new camera runtime or phone walk.
