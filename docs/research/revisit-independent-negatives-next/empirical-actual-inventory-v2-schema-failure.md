# Second actual inventory attempt exposed the terminal-column assumption

Actual plan`4ba432196f6f704e1f0d158f8cff7d598171e84a04441048c0a93cfec5be30c7`,
source commit`44b39b40`, output`-b`. Exit1/full timed Bash1.51s, owner0.979117s.
Peak RSS29,270,016B, source pre/final guards held, post-success flag false, OOM0.
The producer correctly accepted the owner-created empty directory, then refused
the first actual Maggie header. No numeric CSV row, index query, inventory or seal
was produced. Both3entry epochs/2groups were absent at postreturn audit; no live
process was independently captured because this failure also ended quickly.

The authored parser/fixtures incorrectly required a terminal empty column, copied
from the earlier BBG schema convention. Header-only inspection of both complete
Maggie sources instead establishes124**nonempty unique** column names, terminal
`vl53l1x_time_ns`. All seven existing selected RM3100 columns are unique at104–110.
Both1082B headers have SHA256
`98ff727ca38c648cd8c0d0995be1beaca2a78ef2c1dccf81460e445bf523810c`.
No row values were inspected during this diagnostic. Full expanded CSV hashes
already bind this exact header/layout; no new source or alias is introduced.

The minimal schema fix requires124nonempty unique columns plus the same seven
declared magnetic/time fields. A ninth authored control accepts a nonempty final
field and refuses the erroneously padded layout. All feature units, calibration
profile, exact source ns arithmetic, matcher, thresholds, cadence, window/stride,
complete-source universe, physical uncertainty and reference exclusion stay fixed.
This is a source format correction, not evidence of numerical matching success.

Failed receipt SHA256:
`2f5f12353e4be940bc0b0cf49c83e8ba1b1737f1cc3a576c0bce259b2a1b571f`.
Terminal SHA256:
`321887a5ecd802475f6ff0f0a67865431901e092280659a26ff4a5e6e5cb0e26`.
Safe textual schema proof SHA256:
`3381467b18007cabe1ac26b5d164e68ab698532181a6645b67750d8cfe3eb7ef`.
Exact safe artifacts persist under
`results/empirical-actual-inventory-v2-terminal-schema-fail/`; raw sources/failures
remain external. The new nine+two controls and any actual retry need fresh root
admission. Prior failed plans/outputs remain unchanged; no reference gate opens.
