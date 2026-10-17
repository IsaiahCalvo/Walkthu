# Isolated current full application gate

Source preparation is complete; **the full gate is UNRUN**. This checkout starts
at `925a146ba066188fd36c0774db77d75f67ca7be1`. Application/package source is
unchanged. `run.py` invokes the unchanged checked-in application supervisor and
its true `npm run verify:lint`: lint, all shared/web/mobile Vitest suites, bundle
audit tests, all typechecks, shared/Next production builds and client audit.
One Vitest worker and the 2048 MiB Node heap preserve all assertions/deadlines.
The externally measured whole invocation is capped at 3740 s; the unchanged
inner supervisor caps npm execution at 3600 s. Every timeout/failure stays failed.

The root authorized copying explicitly installed dependencies because Next 16's
actual default Turbopack cannot resolve external symlink packages outside its
configured root. `prepare.py` copied 64,826 regular files, 1,537,783,532 bytes,
in actual Bash 44.67 s (internal 44.566988 s), exit 0. Source/target body digests
match, source identity is stable, and copied files have distinct device/inode
identity. The original React Native WebView alias was dereferenced into an owned
copy; all workspace aliases point to this checkout. Six generated Vite caches
were omitted and retained untouched at their original locations. No install,
version change, hardlink, original `.next`, dist or build-info mutation occurred.

External original manifest SHA-256:
`2f3ea9257aa2bb8a3aff186ce6769f9473d10157ff4a39656bbc495202542847`.
Its path is `/tmp/walkthu-full-gate-installed-copy-20261017/dependencies.json`.
An actual Node 22 resolution audit resolved 30 module/workspace combinations,
including the nearest iPhone experiment package, inside this checkout only.
A read-only full body rehash took 7.111061 s. These are preparation checks,
not application test/build results.

`freeze.py` binds every tracked checkout body, including all apps, packages,
scripts, experiments, Supabase migration/DB fixtures and root configs, plus
`go-vio-runtime/contract.cjs` and the iPhone package scope.
The outer caller hashes this complete source and all copied dependency bodies
before and after execution, in addition to the unchanged inner Git guards. New
Vite caches remain owned generated output. Defaults, app code, package versions
and the npm verification command are unchanged. Standalone Node MJS controls
outside the default Vitest include are **not** implicitly covered by this gate.

Free official static Google font downloads for the genuine production build are
authorized. Inherited proxy, CA trust and authentication guard variables are
preserved without logging their values. No mocked fonts or substituted CSS are
permitted. Telemetry is disabled; customer documents, secrets and original caches
are not copied. Actual network/certificate failures remain actual build failures.

After copying, a planning observation measured conservative anon+shmem+kernel
4,951,519,232 B and tmp free 5,140,713,472 B. The future own growth allowance is
3 GiB; initial other growth reserves 5 GiB for the browser/minor lanes. Admission
must be measured again immediately before execution against conservative 15 GiB,
all three OOM counters zero, tmp 512 MiB and workspace 128 MiB floors. Samples are
best effort, not an enforced memory/output quota. No original output cutover,
cache deletion or source retirement is involved. All failed/partial new output
is retained; SIGKILL/host loss can leave a pending receipt requiring recovery.

Root must inspect the final plan and grant execution separately. A released
plan alone is not a test result or automatic permission for a retry.
