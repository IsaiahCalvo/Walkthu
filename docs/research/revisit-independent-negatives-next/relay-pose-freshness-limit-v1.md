# Receive-time coverage does not establish optical packet freshness

The current public relay loses provenance that would be needed to establish
fresh optical exposure or close the historical common-world qualification. This
source finding does not alter the passed clock/tracking receipt, whose claim is
limited to reported receipt-time and tracking-bit coverage. It is not evidence
that a specific stale packet occurred in test2/test3.

In the inspected current `src/main_files/opti_serial_relay.cpp`, lines 348–354
receive a datagram and parse its messages. Lines 369–372 obtain a new logger
time. Lines 378–396 update persistent `xb_msg[msg.id]` only for rigid bodies that
are present in the parsed messages. Lines 455–460 then log the entire persistent
per-body packet vector and the new logger time. The current Optitrack parser can
return an empty message vector for an unrecognized packet type. A missing-body
or non-frame iteration can therefore log an older stored body packet, including
its previous tracking bit, with a newer logger epoch. The code does not clear
all stored body validity before each receive-loop iteration.

`src/optitrack/optitrack.cpp`, lines 299–305, reads a NatNet frame number for
verbose printing but does not propagate it into the logged body packet. Lines
403–406 read mean marker error into a local variable, which is also discarded.
The parser copies native body coordinates/quaternion and tracking validity, but
those fields do not by themselves identify the historical world origin, rigid
body definition, optional Y-up/NED transform or software/configuration revision.
`src/common/printing.cpp`, lines 147–170, writes body values and tracking state
without the NatNet frame number, exposure time or per-observation marker error.

The dataset's archive notes place both test2 and test3 after the explicit
rigid-body change following test1. That supports a common experimental session;
it does not attest that no world reset, transform/configuration change or
rigid-body redefinition happened between the two files. Matching CSV header
names and all-valid tracking bits cannot supply the missing attestation. The
inspected source is current public code, not a recovered 2022 executable.

One future nonnumeric diagnostic could count exact repeats of the logged
`u_Time` text token, preserving every row. It would report a possible held-packet
symptom without unwrapping or applying radio timing. A non-repeated token would
still not establish exposure freshness: the relay may parse repeated/held NatNet
content with a new receive time and assign a new packet time. No token, tracking
or timestamp check can establish cross-file metric position correctness here.

The cached source body identities and Git blob URLs are sealed in
`relay-lossy-provenance-audit-v1.json`, SHA-256
`eeabb56e74bf765e0978bc3db87f8372e17f1f340f99c8649a90413740978e5c`.
The exact source blob URLs are:

- [Receive/update/log owner](https://api.github.com/repos/JacobShatto/mocap_serial_relay/git/blobs/331fbe3ac982e53ea7922d478c149f5f69e36741)
- [NatNet parser](https://api.github.com/repos/JacobShatto/mocap_serial_relay/git/blobs/b4cc03bf04e300aea358f27cdcd6ae5e211d099c)
- [Body packet printer](https://api.github.com/repos/JacobShatto/mocap_serial_relay/git/blobs/3e64cd490c54bf3b61a9e64e640673ac032e63f6)

The cached tree identity is `0e1533377282ee468b7894ffd279a4d67fe2b28e`.
Its branch commit was not recorded; neither that tree SHA nor any blob SHA is
represented as a commit. The historical 2022 executable/revision is still
unattested. A static trigger consistent with the inspected code is: one valid
body packet populates the cache; a later non-frame datagram yields no body
messages; the empty update loop leaves that body cache and tracking bit intact;
the unconditional logger emits them with a new epoch. This is source analysis,
not an executed reproduction or evidence that this sequence occurred in the
recordings.

The already cached ZIP central directory has 2,352 entries. A name-only audit
found no `.tak`, `.motive`, `.natnet`, `.pcap`, `.ttp`, `optitrack` or `rigid`
substring, and 19 `chrony` matches. This does not prove absent artifacts under
different names or outside the selected archive, or establish capture-specific
clock bounds. It involved no additional member body acquisition or parsing.

Artifacts that could resolve the missing chain include the historical capture
revision/binary and launch options; Motive session/project/calibration and rigid
body definitions attesting an unchanged world/body origin and native units for
both episodes; original NatNet/Motive frames with exposure/frame IDs and quality
fields mapped to CSV rows; and capture-specific measured clock/exposure/receipt
error bounds. Recovering these existing artifacts, rather than a new owner walk,
would be the relevant qualification path. Without them, a physical-FPR claim
from these two files remains genuinely blocked. A conditional native-coordinate
disagreement diagnostic would not resolve that block.

This investigation only read current source and archive
notes; it did not parse any new recording fields, fetch customer documents,
rerun a matcher, sort/delete/replace source rows or change the frozen windows.
Historical units/frame, pose freshness, candidate truth and physical FPR remain
unqualified. Numeric pose consumption still requires a separately admitted
bounded diagnostic with explicit conditional claims.
