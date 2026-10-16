# Hooked build post-only source continuation

The actual failed build at 2781e09 preserved all five successful compiler/link
commands and its dependency-admission failure. The parser incorrectly rejected
repeated prerequisites within valid GCC/GNUld output rules. The new post-only
parser retains every occurrence and tests all five real emitted records; unknown
inputs, duplicate output rules and unsafe lexical alias resolution still reject.
Original source 47d5, five compiled outputs and all numerical bodies stay unchanged.

The executable entry reuses the already-reviewed stdlib verified-source bootstrap
and bounded loader/smoke/parser helpers. Before loader execution it must bind the
exact compiled source, all five command/output/depfile identities, original 3999
input before ledger and all 4219 prerequisite occurrences. It creates current
post-only before/after ledgers, never an invented immediate historical snapshot.
Extra link aliases are restricted to the already-approved canonical runtime ELF
bytes; missing/changed/unlisted compile/header inputs cannot be waived.

The first whole stage spent 144.307429735s. The new stage declares 150s inner and
at most 155.692570265s actual outer inclusive time, preserving the original 300s
aggregate budget and old failure. It runs four meaningful fixture controls first,
then actual loader/six smokes/eight parser rejections, with no compiler or public
data. A current postcheck acceptance still needs independent actual review and a
fresh explicit lease before the six unchanged GT-free cases. No seed selection,
observability/metric-provider or missing physical calibration claim follows.

Only source/metadata reading, AST and small artifact metadata hashes were used
in this preparation. The four authored fixtures and post-only entry are unrun.
No original input namespace/full-runtime rehash, loader/parser/compiler, native
capture, image/IMU/GT/reference/pose-label input execution occurred in this source
lane. Exact command and remaining-budget admission are in post_only/PROTOCOL.md.
