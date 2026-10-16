# Changed output filesystem, zero-query failure preserved

Root authorized /tmp/walkthu-jsfeat-replenishment-quota-external as the output
filesystem after the original /workspace attempt failed its2GiB reserve with
zero queries. This is a separately frozen storage change, not an unchanged
replay or relaxed reserve. Source inputs stay in their existing cache; no image,
IMU/customer data is copied into another staging tree. Only derived local raw
outputs/logs use the new fresh UUID directory. All remain outsideGit.

The hardcoded accepted root and current command documentation change only.
Diagnostic-only preflight metadata amendment is retained. Numerical algorithms,
601/301/1/2 counts, all gates and600/590s per-attempt budget remain unchanged.
The earlier5.106421287s failed interval remains separate; no combined600s pass
claim is made. Actual free-space metadata for /tmp must be recorded before
launch and by the per-case reserve guard.512MiB output remains a bound, not a
disk quota; /tmp is a separate filesystem but its shmem shares the cgroup RAM
budget with application/native jobs and reclaimable cache. Parent reports the
guest has terminated. This is not isolated machine/latency qualification.
