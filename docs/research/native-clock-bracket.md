# Native clock-read bracket mapping

`packages/shared/src/indoor/clock-bracket.ts` implements a conditional clock
mapping primitive. It needs an actual native clock read, with host session time
sampled immediately before calling and after receiving that read. The native
value must be read between those host samples. A sensor callback timestamp,
first received sample or estimated offset is not a substitute.

The caller supplies an independently owned session/source/host epoch and an
explicit relative source-to-host rate bound with evidence. Missing rate bounds
produce unknown. API common-rate claims and experimental assumed bounds remain
distinct in copied provenance. The function cannot verify those claims itself.
Camera timestamp-family linkage to the native elapsed clock remains a separate
source gate; this helper does not join arbitrary camera/IMU clocks.

Native nanoseconds stay exact decimal strings. Only bounded integer differences
are converted. Both host endpoints, source delta and rate error round outward
to integral milliseconds before deriving a midpoint/radius. Those are conservative
API-clock intervals under the input assertions, not native timestamp precision or
physical acquisition-error bounds. The latter remains null.

Engineering admission bounds are a100ms read round trip, a1000ms reference age
and source extrapolation horizon, and a24-hour host session. Scope changes,
rollback, unavailable reads, unbounded rates, out-of-horizon events and intervals
crossing session origin never get a usable mapping. An entirely future interval
relative to receipt fails; an interval partly beyond receipt stays unchanged and
must mature before any downstream acquisition-time gate accepts it.

No native clock getter or live consumer is wired yet: the baseline Android API
compile is active on its unchanged source. A future view-scoped clock getter must
return the current native session epoch and actual elapsed-realtime ns, or an
explicit unavailable state. Its host owner must retire cached reads on camera,
foreground, host clock or session epoch changes. Obtain/revalidate actual source
evidence for the relative-rate model before using it. No source poses, physical
floors or walking headings are produced by this primitive.

Tests are authored interval/epoch contracts, not device synchronization evidence.
They have not run yet; run focused shared tests/types after the active native
compiler releases the shared CPU lease.
