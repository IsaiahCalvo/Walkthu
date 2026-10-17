# Isolated gauge bridge handshake and render containment

The worker document first announces availability. The held native-effect transport
actively requests a monotonically identified hello, and only its exact reply
activates the bridge. Duplicate acknowledgments are idempotent. Ref reattachment
re-handshakes a retained document without assuming another load event. Source
owner generations, source read ordinals and independent estimator provenance
remain separately validated. Parent-only irreversible disposal is preserved.

A scoped React boundary withdraws the worker on render failure while retaining
camera observation and recorder siblings. The existing outer camera boundary
also protects recording if the whole optional camera subtree fails. The new
boundary was actually rendered using installed ReactDOM and jsdom with an
authored throwing component; this is not native-manager or physical Go evidence.

Actual controls: 27/27 PASS, exit0, supervisor6.8616s; build0.2496s,
Node tests6.5949s. CPU4, Node heap256MiB, sampled own group235253760B
under512MiB, whole60s/inner55s, source132 held, cgroup OOM counters unchanged.
The prior attempt is retained in worker-v3-controls-red:26/27 assertions passed,
but an old fixture omitted the now-required ref hello, and ReactDOM asynchronous
cleanup outlived restored globals. The corrected fixture invokes the actual
transport attach path and awaits scheduler cleanup. Production thresholds did not
change. V3 supervisor6.7065s/build0.2599s/tests6.4376s.

Earlier v2 controls remain valid only for their source. Its49.444s supervisor
comprised0.410s build and49.011s tests (actual CPU user31.20s/system7.35s from
external timing); the longest TAP tests took25.821s and8.637s. Concurrent workload
was present, but no cause for the difference from v1/v4 was established. These
substage times must not be represented as pure geometry throughput.

Final generated program:128465B, SHA256
763cbe9632cf6afa9434c69770c30b1ab4cee956362967e678c31406c263c88e.
Exact34 source/notice hashes are in gauge-worker/worker-source.json; generated
outputs are explicitly excluded from the supervisor input set. All original
receipts remain unchanged. Worker clocks describe processing only. Native Go
availability, native rendering, physical correctness, off-thread responsiveness
and the new Metro export remain unqualified by these controls. Existing published
lab/QR and held0.5 release artifact were not changed.

Next: independently execute this exact generated IIFE in a separate Node worker
against the sealed canonical305 workload and unchanged authored PnP positives,
with main-thread heartbeat and exact numerical/provenance comparison; then
qualify the final combined source with actual Metro before any publication.
