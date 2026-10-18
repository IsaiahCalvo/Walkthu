# First actual inventory attempt failed before numeric parsing

Actual plan SHA256`8ac3d86e37e934e72ae619259c7e342f92c01b8dc17d369adf08381391c62def`,
producer`934a20d7...`, owner`8155aac9...`,29source/data/tool pins.
Tool exit1, full timed Bash1.51s, owner1.197022s. The error was output ownership:
the execution owner created its fresh output directory, then the producer called
`mkdir()` on the same path. `FileExistsError` occurred before index construction
or CSV numeric parsing. No inventory/seal exists and no reference gate opens.

The NumPy2.3.5 selected entry/core runtime identity checks passed. Source pre/final
guards held, post-success guard was correctly false; measured peak RSS28,913,664B
and all OOM deltas0. All3entry epochs/2groups were absent at independent postreturn
audit. The owner ended before an independent live /proc observation could capture
it; entry identities are from the actual receipt, not a claimed live root capture.
The absent external pycache prefix remained absent. Source files/raw bodies were
preserved. No NumPy index query or magnetic value interpretation completed.

Exact failed receipt SHA256:
`81c4f52c7cfce39735addcf7b3c9ca0d926cccfeb2e61fe8ffbf1b2bbd7393b3`.
Independent terminal SHA256:
`06b73af47732522138514da5011e6ce2b02081ca4c47ae3b94e2ff2e2d092f12`.
Safe complete receipts persist under
`results/empirical-actual-inventory-v1-output-owner-fail/`.

The minimal fix accepts an already-created **empty** owner directory and refuses
nonempty/reused outputs without deleting or rewriting their files. An additional
authored regression exercises new/owner-created empty directories and preservation
of a prior artifact. The producer therefore needs eight controls, plus the same
two owner controls against its updated source pin, before a fresh actual attempt.
No matcher threshold, window, stride, source selection, calibration or evidence
quality rule changed. The proposed128MiB/80work90whole/8MiB inside192MiB caps also
remain unchanged. Original failed outputs and all older source/runtime plans are
retained. Fresh attempt output and absent pycache prefix use new`-b` paths.
