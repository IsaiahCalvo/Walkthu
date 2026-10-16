# Mechanical runner amendment after first execution

The first pinned assessment reached 12/12 controls and 26/26 scoreable queries,
then exited1 in finally because this runtime omits `/proc/PID/task/PID/children`.
Its exact executed runner, pending receipt, numeric aggregate and terminal failure
are retained under results/initial-runner-failure. Duration was not finalized;
it remains unknown. This was not a clock namespace mismatch: a subsequent
metadata-only check confirmed matching getpid/proc self IDs and absent children
interfaces.

Only run.py cleanup changes: scan bounded /proc status parent IDs, retain any
incomplete scan as unknown/failure, and always save the result. This single-process
runner creates no subprocesses. No scorer, data, reference association, anchor,
threshold or expected denominator changes. Numerical code SHA remains
82c0ad11ab2df48e939867201b2f218009d7bf0861f808bf5cd6439d4be9c9bd.
Original protocol SHA remains d7f2579116af8ae184f2f67c47044d164bbd7ab334a66533a00c5d8f95ba24b5.
Repeat once on CPU2 within the original aggregate180s compute budget; no new
estimator execution. Compare aggregate bytes with the retained first result.
