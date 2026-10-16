The completed page-link proof's ephemeral Next server on port3016 was retired on
2026-10-16 under root's explicit scoped authorization. No app/cache/data files were
deleted and no other runtime received a signal.

All three owned processes had cwd `/workspace/scratch/page-link-focus/apps/web`,
UID1000, process group/session130301: bash130301(start ticks8604449), Next CLI130302
(8604460), Next server130322(8604678),100ticks/s. Approximate starts from boot time
were01:50:39/01:50:39/01:50:41UTC. The tree remains at retained branch
`feature/page-link-focus`, commit7aa48427077f23c45ed293438a886901e3a0b3ed.

The port listener belonged to130322, with no current TCP connections. Stat-only
scope inspection found exactly the three named group members/descendants. Root,
Activity, JS, Mono, and Tracking explicitly confirmed no active3016 dependency;
Dense was completed and root confirmed it also had no consumer. Root types and
Tracking's guest use other scopes. No environment file or /proc/environ was read;
inline local fixture assignments in the recorded bash command are redacted.

Immediately before signaling, all named PID start ticks, UID, cwd, session and
process group were revalidated. Only130322 received SIGTERM. Its CLI and bash
exited naturally: all three PIDs disappeared and group130301 became empty within
0.603633s. No SIGKILL, process-group broadcast, or other process signal occurred.
Port3016 no longer listens. The server worktree, .next cache, handoff log and
retained actual UI proof commitf15da155 remain; HEIC proofcc874240 also remains.

Observed memory.current decreased17174355968→16998506496B(−175849472B), and the
conservative anon+shmem+kernel sum14929379328→14752342016B(−177037312B). These are
shared-cgroup observations during concurrent root-typecheck/guest activity, not
an exact attribution to the server. Before per-process RSS was1704/56064/259704KiB;
RSS includes shared pages and must not be interpreted as exact freed capacity.
OOM and OOM-kill counters remained0. Fresh admission is still required for a new
full application gate; this retirement alone does not prove a future memory cap.

The first metadata collector encountered an unavailable task/children path;
independent PID stat/UID/cwd reads replaced it before any signal. It was never
treated as evidence that the processes had already gone. This is resource
retirement only: no browser/test, hardware or application qualification claim.

Exact sanitized metadata and action results are in the adjacent JSON files.
The archived stop script records the executed method, not a command to rerun
against these expired PIDs. No cached proof or asset hashes are retroactively
claimed unchanged when they were not measured both before and after the signal.
