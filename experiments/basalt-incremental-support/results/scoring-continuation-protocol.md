# Separately declared scorer continuation (source-only before release)

The original 30-second scorer attempt remains a failed/exhausted attempt:
30.712059621000662 seconds, actual exit -15, timeout true, within-budget false,
no child true, zero active owned processes/groups. Its receipt, attempt ledger,
pending comparison and empty log are copied byte-for-byte into
`scorer-original-failure/`. The original supervisor source is retained too.
No numeric comparison passed; the precise timeout phase is unknown.

No SDK verification function is called by score.py. Its imported prior replay/
build modules define SDK helpers without calling their main entrypoints. The
scorer hashes the pinned method's 854 files (672,771,735 bytes), component's
24 files (235,299 bytes) and runtime's 12 files (12,769,045 bytes), before AND
after scoring. It also verifies the original parity helper/receipt closure and
hashes/loads 14 current input/output files per runtime: total source file sizes
28,843,926 native, 28,835,106 Node and 28,833,033 Chromium. These are stat-only
size observations, not a measured phase profile or a reason to skip any check.
Its empty stdout/still-pending comparison cannot identify the interrupted phase.

New declaration: **180 seconds cumulative scoring wall**, including the original
30.712059621000662 seconds and all current admission, mandatory verification,
comparison, cleanup and bounded metadata work. Maximum new wall at launch is
149.28794037899934 seconds. This does not change the original 30-second result.
No threshold, scorer, fixture, baseline, math, application or method changes.
No build or native/Node/browser candidate runs. No SDK execution or download.
No fitted alignment/truth input/reanchor or physical qualification.

The only executable child is the exact original score.py argv from the already
published runtime handoff, using the exact interpreter and three successful
terminal runtime receipts. An external audited Budget supervisor imports the
original failed attempt verbatim into a NEW explicitly declared 180-second
ledger. Its early monotonic start includes metadata admission/import in the new
attempt and leaves the original ledger unchanged. A three-second cleanup reserve
reduces the child's deadline; the cumulative 180-second ceiling still governs.
All exit/status/cost/cleanup and original unknowns remain retained.

Admission validates small source/plan/old-failure/terminal metadata identities,
canonical prior cost and explicit failed/out-of-budget original status. It cannot
borrow another comparison. Existing continuation markers or ledger prohibit a
silent second invocation. The fresh pending receipt precedes validation; existing
receipt is preserved under attempt-history. Interrupted/pending/new failure never
looks like completed success. Admission failures before child execution are
recorded explicitly and require a newly reviewed admission before any retry.

The new wrapper emits only host-elapsed outer markers: fresh receipt, lineage
verified, budget opened, scorer starting and scorer exited. It does not modify or
instrument frozen scorer internals, so these markers cannot claim a particular
internal timeout phase. Literal raw event/pose/reference or acquisition-clock
rows remain external. Only derived aggregate comparison and hashes may enter Git.

Requires independent source ACK and root's separate exclusive CPU release after
current application checks. Runtime/source frozen identities remain historical
1633/cf697/c411/b223; later evidence commits do not change those bindings.
