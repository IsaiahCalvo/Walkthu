# Isolated current full application gate

**The full gate actually PASSED**, tool exit 0, complete Bash 876.57 s. Its held
source was `328b29674849493741e93f79d970af779ba2eedc`, with unchanged application/
package source from `925a146ba066188fd36c0774db77d75f67ca7be1`. See
`actual-result.json` for the exact plan, receipt/log hashes and evidence limits.
`run.py` invokes the unchanged checked-in application supervisor and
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

The sole actual full attempt used plan SHA-256
`346944d0963cfaae24dce18b737f9e07fb92b0aef3a856201094a6575a93a0ad`.
After the browser's actual pass and process cleanup, its future 4 GiB allowance
was removed; the fresh plan retained own 3 GiB plus other 1 GiB. This was removal
of an absent concurrent job, not a reduced own forecast. Both earlier plans
`18fa5b66…` and `63e8b646…` stay unexecuted.

Lint passed; shared 675/30 files, web 2343/303 files, mobile 577/45 files and all
11 bundle-audit tests passed. All three typechecks, shared build, genuine default
Next 16.2.10 Turbopack production build and client bundle audit passed. All
12,283 tracked input bodies and 64,826 copied dependency bodies held before and
after the command. The known 276 inner PID epochs, both inner process groups,
and three independently observed outer epochs/groups were absent after return.
All 834 resource samples had zero OOM counters; peak conservative memory was
7,949,455,360 B, minimum tmp free 4,298,686,464 B and workspace 568,463,360 B.
Maximum sample gap was 16.931923 s, explicitly best effort rather than continuous
observation. No original outputs/caches/dependencies were changed or removed.

This is application integration/build evidence. It does not establish physical
device tracking, native APIs, positioning accuracy, or standalone Node MJS tests
outside the default Vitest include. All old failed gates and artifacts remain.
