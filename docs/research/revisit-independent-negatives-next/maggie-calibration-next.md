# Next fixed source task: Maggie header and tiny calibration member

Originally prepared source only during the default full-app gate, with no source
acquisition or runtime at that point. After that gate released its heavy lease,
three authored schema controls and the exact separate acquisition both **PASS**.
Controls: tool0/Bash0.70s. Acquisition: tool0/whole Bash4.62s, outer4.300s,
driver3.803s, combined peak34,000,896B under128MiB. All five controls/thirteen
outer/ten logical source/tool pins held pre/post/final. All entry owner/timeout/Bash
epochs and child groups were absent after return; OOM0. The original frozen plan's
SOURCE_READY/UNRUN field describes preparation, not this completed evidence.

Safe evidence: `results/maggie-calibration-source-v1/proof.json` SHA256
`4e146d5f391c10002368d7feaa1746ced296f9168f33b5b75060eb86ec980dc0`.
Outer receipt `481433961d381397fbae40db6616745a9abc1e9940fc4cfc2ff55453495dca63`;
inner receipt `d4ed2623b01b8bf557b18875d9869f8013b1c0d1aa2e033c7cc29e4d38d49c51`.
The actual Maggie header has124 fields, including raw RM3100, logged calibrated
RM3100 and exact `rm3100_time_ns`. The16KiB compressed prefix SHA256 is
`08d247c5496c6a15062df9ce99c559928b890eb16b3a115ea79a04b581be1d73`;
its bounded expansion is64KiB, **not whole-member integrity**. No Maggie row values
were parsed. The complete109B calibration EOF/CRC passes, observed SHA256
`9fb5b235498185e25272a36f06814de39e6e8310d984aa56b1b4029aa333b2ca`.
Only finite/nondefault/nine-parameter/nonzero-diagonal schema was evaluated;
coefficients remain external and applicability is still unknown, applied=False.

Exact plan:
`experiments/revisit-independent-negatives-next/uav-maggie-calibration-plan-v1.json`
SHA256 `91b57c37d2c3c8642a0e73c21a301a8bdb2e31ab4983bfe18a76051db2777fb8`.
Driver: `inspect_uav_maggie_calibration.py`. Three authored schema controls in
`test_uav_maggie_calibration.py` pass under exact plan
`0181a35a7c52d8d7a310530a0923626559df262d1feb50703be0eb3bff81329d`.

The source selection was fixed before any values were seen:

* `20220414_researchData/flight_data/test2_maggie.csv`: only the16KiB compressed
  prefix needed for textual column names, at most64KiB expanded; source rows are
  neither parsed nor evaluated. This cannot establish a whole-member CRC/hash.
* `20220414_researchData/calibration/20220414_outdoorCal.cal`: exactly71 compressed
  bytes/109 expanded bytes from the cached directory, with complete-member
  EOF/length/CRC and observed SHA if successful. No whole-archive claim follows.

The four exact Range requests are two30B local headers and two bounded
name/extra/payload requests. Response status/Content-Range/byte count/local member
identity must agree with the sealed metadata. Ignored ranges, redirects, format
changes, stalls and resource failures terminate the attempt, without retry or
fallback to the3GB archive. Raw partial Maggie bytes and the109B calibration file
stay external. Git/messages receive only textual schema, counts, hashes and flags.

Executed acquisition bounds: own128MiB address-space/RSS, CPU0,
10CPU-seconds,18work/20whole seconds, output below1MiB and512MiB disk reserve.
Fresh anon+shmem+kernel + an additional conservative own128MiB +2GiB sibling growth
+1GiB margin must remain below15GiB. The own reservation deliberately double
counts current owner memory, rather than silently removing future growth. This is
the admitted joint small-task forecast. It did not reserve compute while the default
full gate held the runtime; acquisition followed root's fresh explicit admission.

The calibration diagnostic follows the **current** pinned MIT driver's declared
whitespace sensor-count1/nine-parameter loader schema. It reports finite/default/
nonzero-diagonal status only. Malformed, unsupported or nonfinite data stays
unknown; there is no delimiter guessing, fitting, numerical correction or output
of coefficients. Even a matching nondefault finite file has applicability,
held-out independence and historical use **unknown**, and `applied=False`.
Its name alone cannot establish that it calibrates the test2 RM3100. The source
selection and the three authored controls require separate root review/admission.

Preserve the established BBG distinction: `time_Since_Epoch_us` is groundstation
receive/log time in the current source, not attested optical exposure time.
`u_Time` is not unwrapped and NTP offsets are not applied. Residual synchronization,
optical capture time, metric coordinate unit and common frame remain unqualified.
Do not promote Maggie raw-uT rows to calibrated input based on a header alone.

A concrete follow-up can test applicability instead of leaving it indefinitely
unknown. If Maggie actually exposes both raw and logged calibrated RM3100 fields,
and the tiny file has the supported count1/nine-parameter schema, separately admit
an audit of the **first32 source-body positions**, including every invalid,
unavailable or truncated position in that fixed denominator. Do not scan for32
valid rows or replace rejected positions with later rows. Compare one fixed author-file
transform with logged calibrated values, without optical pose, coefficient fitting,
held-out selection or threshold search. This checks transform compatibility with
the recording; it does not establish physical calibration accuracy or parameter
training independence. Such a row audit is **outside** the present header/tiny-file
plan and cannot run under its acquisition grant.

That arithmetic design is implemented in `author_calibration_compatibility.py`
and four authored cases in `test_author_calibration_compatibility.py`. Both the
four controls and the fixed32-position actual retained-prefix audit now **PASS**
after separate admission. No row parsing occurred during the earlier full-gate hold.
The current public logger serializes both raw and calibrated components with
`%.4lf`. Declare each scalar half-quantum as0.00005uT **before** any body/calibration
values are inspected. For the fixed linear transform matrix M, each output's
necessary compatibility envelope is0.00005×(1+sum(abs(M row)))uT: raw serialization
error propagated through M, plus output serialization error. The three transform
dependencies follow the pinned author's small-angle arithmetic with exact rational
values; no pose, fitting, sweep, empirical epsilon or numerical reordering enters.

The diagnostic counts only whether each logged component falls inside that fixed
envelope. This is necessary axis-wise serialization compatibility, **not** joint
three-axis feasibility, bitwise historical C arithmetic, coefficient-rounding
attestation or a physical accuracy interval. Unsupported decimal precision,
clock/schema failures, raw all-zero/read-failure ambiguity and missing prefix rows
stay explicit unknowns. A bounded decimal representation prevents malicious giant
rational allocations; it does not certify conditioning. The helper preserves every
position in32 and does not output coefficients or raw measurements. Use the
future retained Maggie prefix if it contains those positions; a truncated prefix
can produce honest unavailable counts without new acquisition. Extra body bytes
would require a new separately bounded plan.

The retained-prefix offline gate is now **completed** under exact outer plan
`maggie-first32-outer-plan-v1.json` SHA256
`0b5509290bc8d5e6246a1afbaed4e1668cac8a375cea95bac833fca1158306a4`,
leaf plan `maggie-first32-leaf-plan-v1.json` SHA256
`4e603c966e5ec52b1e77ba86893e7d27dbc7c22e6d448e18d4e2b4c587e507cb`.
Nine source/tool/input pins bind four authored controls followed only on success
by one fixed first32-body-position diagnostic. `audit_retained_maggie_first32.py`
uses only the existing16KiB compressed prefix and109B calibration, with no HTTP
or extra source rows. Proposed whole10s/work7s/CPU0/combined128MiB uses the same
fresh own128MiB+other2GiB+inside1GiB admission and complete epoch/group/OOM checks.
The leaf returns safe counters/hash identity only; it never emits coefficients or
sensor values. Fresh parent admission preceded this single actual execution.

Actual result: four authored controls PASS, then all32 fixed body positions were
available and compared, all96 scalar axes within the predeclared serialization
envelopes; missing/unavailable0. Tool0/whole Bash0.75s, supervisor0.636s, combined
peak16,908,288B. Nine source/tool/input pins held pre/post/final, owner/timeout/Bash
epochs absent after return, child groups empty/OOM0. Receipt SHA256
`c5d4bf52ab9dc9983b21bdf35046a1ae1cff1ecb7359b8acd33a3b667c96dc5b`;
safe result `609d654381d8cc5fb0a5acc8e802c73c48ccbb5f440dc98ad4befa1d595b3909`.
Evidence lives in `results/maggie-first32-v1`. No network, optical reference,
source matcher, extra body acquisition, fitted threshold or automatic calibration
promotion ran. This gives concrete first32-row logger-transform compatibility
evidence rather than relying on the calibration filename. It does **not** establish
whole-recording applicability, physical accuracy, parameter-training independence,
joint interval feasibility or historical compiler/hardware attestation.

If these sources qualify, the next useful experiment is an actual empirical
revisit replay on the preselected test2 enrollment/test3 held-out episodes, under
a separately frozen complete source/clock/unit/frame/calibration protocol and
bounded acquisition. Close and persist the entire feature-only training/query
inventory before reference loading. Preserve every abstention/unknown. Report
supplied-reference point separations separately from the strict8m full-window
negative admission; do not manufacture8m negatives or physical/population FPR
from a small arena or missing error bounds.
