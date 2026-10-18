# Final integrated default gate — SOURCE ONLY, no runtime admitted

Use the final integrated product commit after current types and H7 are terminal.
Keep the historical full npm PASS / extra-wrapper timing FAIL separate.

The b8 full production build occupied59,377,911 logical /61,702,144 allocated
bytes. That is evidence, not an upper bound on a later build. H7 may retain up
to384MiB of new dev output plus its sparse source and dependency directories.
Consequently the current full-source TMP budget is **not** a post-H7 admission.

## Practical next sequence

1. After H7 terminal/proof sealing, obtain actual TMP free space, H7 source and
   generated-output inventories, and the final canonical product commit. No
   further H7 runtime or hardlink creation may overlap the final snapshot.
2. Prefer a NEW TMP worktree with canonical product source and ordinary-file
   dependency hardlinks from the NEW owned H7/V6 dependency copy. Make every
   workspace and `.bin` alias internal to the new root, pointing shared/web/
   mobile aliases to that root's exact source. No external dependency symlink,
   install, postinstall, upgrade, root widening or old cache write.
3. Reduce duplicate source allocation by linking only same-hash, unchanged
   canonical files from the NEW H7 source; copy missing/different final files.
   Never link its authored generated route or overridden Next config. Record
   intentional inode nlink/ctime changes separately; preserve original bodies
   and historical manifests. All tracked source remains available if this
   actual incremental allocation fits. No static case/test exclusion is added.
4. Create **only in the new root** `apps/web/.next` as a symlink to a NEW owned
   `/dev/shm` output directory. Retain exact default `distDir`, Next config,
   project/Turbopack root and npm commands. Existing old output aliases and H7
   outputs stay untouched. External evidence, npm/node caches and temporary
   files also use NEW `/dev/shm` paths. Normal Vite and tsbuildinfo paths remain
   where unchanged configs put them; do not invent relocation environment APIs.
5. The symlink layout is a **candidate**, not yet qualified. The actual current
   `npm run build` (shared plus production web) should qualify it before waiting
   for a complete suite. Keep its first output/cache and report that any later
   complete gate uses this newly warmed output. Build failure is real evidence;
   do not mock fonts, substitute CSS, change bundler/config or claim support.
6. If this layout succeeds, run unchanged `npm run verify:lint`, all stages.
   Three Vitest workers /4GiB process forecast /CPU1,3 is prospective and must
   pass fresh aggregate admission. The supervisor supports workers3 and shipped
   Vitest reads `VITEST_MAX_WORKERS` into `resolved.maxWorkers`. Two available
   cores do not promise threefold speedup; postgres `fileParallelism:false` stays.
   If4GiB plus output reserve cannot fit, retain the previously measured
   one-worker/3GiB configuration in a NEW explicit plan; tests remain identical.

Keep `NODE_OPTIONS=--max-old-space-size=2048`, matching the actual earlier full
gate plan, not768MiB. This inherited heap applies to the unchanged default tsc
and Next children as well as tests, with a separate4GiB aggregate process guard.
The normal full supervisor has a3600s limit for the entire npm command and no
100s individual tsc cap. A separate changed-source type check that timed out at
100s with no diagnostics is UNKNOWN, not PASS; it cannot be replaced by the old
type success. New final default type stages must actually finish successfully.

Use existing inner supervisor with its unchanged3600s command/30s Git-metadata
phases. A NEW outer caller must use prospective90s complete body precheck and90s
body postcheck, not the failed old30s body budget. **Corrected outer bound3900s**
(90pre+3680inner+20cleanup+90post+20publication). The earlier3820s proposal missed
the unchanged inner supervisor's separate30s preflight,20s cleanup and30s postcheck;
its3600s is npm execution only. Preserve one full source/input
manifest and all dependency path/body/alias checks. For shared installed inodes,
hash each identical inode once per phase and separately verify every original/
target pathname resolves to that inode and metadata remains held; this avoids
reading the same body twice without dropping a body or alias check.

Resource admission is phased: materialization first, then charge its actual
source/directory allocations to the baseline. Before each heavy phase reserve
all process RSS, NEW output growth (prospectively256MiB, revise only with actual
byte evidence), actual other actors, and inside1GiB under strict15GiB/OOM guards.
Serialize H7/browser/native work. Actual sampled output/RSS limits and finite
cleanup remain necessary; neither admission nor symlink support is assumed.

## Executable candidate; small guards passed, CLI and Next still UNRUN

`run-final-integrated.py` and `freeze-final-integrated.py` are NEW files; the
historical full runner and failed receipt remain unchanged. Their schemas accept
either the actual default build command or the entire default `verify:lint`.
The build qualifier has a prospective720s inner envelope/940s whole bound; a
timeout is a real failure of that attempt. The full gate retains3680s for the
unchanged inner supervisor/3900s whole. No individual tsc100s cap is added.

Before any invocation, root must admit the exact script/tool bytes and current
resource lease. First perform tiny AST-guard controls using
`check-final-integrated-guards.py`, plus Python compilation into a NEW owned
external cache (never default `__pycache__` paths). These authored controls check
the actual guard function: full body/path coverage, one hash per shared inode,
changed canonical body, replaced same-body inode, changed plan/manifest, external
alias and expired deadline. They do not exercise the CLI, Next or estimator.
**Syntax and all seven controls passed** under the actual128MiB/25s lease;
complete Bash0.941s, sampled combinedRSS33,427,456B, source/tool pins held, OOM0.
See `final-integrated-guard-controls-pass/` for exact inputs, failed initial
launcher, receipt and independent terminal limits. Full CLI/Next remain UNRUN.

After H7 terminal and exact fresh capacity forecast, materialize a NEW complete
TMP source root using `materialize.py` in a separately bounded phase. Its full
source/dependency manifests and receipt must be retained external. It currently
assumes a manifest containing every installed regular-file body in the selected
H7/V6 root and re-creates internal aliases; it must refuse any unrecorded body.
It does not itself prove a future full-gate admission. Never reuse the retired
full-copy checkout. A fresh page-rounded allocation forecast must cover missing
source, newly allocated metadata and normal TMP output growth before linking.

In only that NEW root, explicitly create a NEW empty devshm output directory and
the ignored `apps/web/.next` directory link. No existing .next alias may be
replaced. Freeze a **build** plan with the exact source commit, materialization
receipt, canonical root, new output directory, workers and measured other actors.
Freezer work is prospectively170s with175s internal completion, under a separately
admitted180s/512MiB outer lease. This plan creation hashes real inputs and must not
overlap H7; writing a release flag alone never constitutes root runtime admission.

The caller checks each declared canonical/selected/target source path, every
original and linked dependency path, all internal aliases and exact Git HEADs
before and after the actual command. Hash de-duplication keys on inode while
retaining each pathname's full recorded stat fingerprint. It preserves raw global
memory.current plus full memory.stat and conservatively charges anon, shmem,
kernel, dirty, writeback and unevictable pages. Admission reserves process RSS,
future output growth, other actors and inside1GiB under strict15GiB. Runtime
samples check RSS, allocated Next/evidence output and filesystem floors. These
are sampled guards, not kernel quotas or promises of reclaimable cache eviction.

After a successful actual build qualifier and independent terminal audit, freeze
a separate **full** plan on the same exact source and unchanged installed bodies.
Its previous NEW build supervisor evidence is pinned explicitly as preserved
inputs. Only the newly qualified output may be warmed; this is disclosed rather
than described as a cold build. The full run still executes ordinary build again
inside unchanged `npm run verify:lint`. Do not infer full success from the build
qualifier, old3611 tests, isolated source checks or an npm-only pass with failed
outer cleanup/body/timing guards. Record core and outer outcomes separately.

## Storage fallback if the fresh new root does not fit

H7's proposed sparse checkout is `/tmp/walkthu-browser-gauge-actual-viewer-v7`.
Its authored route is `apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx`
(2772B); its sole stated config delta is
`turbopackFileSystemCacheForDev:false`. It is not a full npm input snapshot.

After H7 proof sealing, a separately authorized reuse can preserve those NEW
owned fixture/config bodies and every unique H7 output in a separate artifact
location, then canonicalize the worktree and fill its missing tracked source.
This saves a second dependency-directory forest and source already present.
It must never overwrite shared-inode source: break/copy owned config first.
If preserving H7 output requires relocation, use a NEW `/dev/shm` destination,
validate the exact source/output byte inventory, preserve a relocation mapping,
then retire only individually validated NEW duplicated output paths. No older
original or unique artifact retirement is proposed. Do not rewrite old receipts.

No unused source needs pruning merely to fit today's numbers. If an eventual
full snapshot still does not fit, a separate explicit import/read-file closure
plan is needed before omitting historical docs/results. The normal tests/configs
and every discovered fixture/migration/module must remain intact. A missing
input is a failure, not a waived stage.

## Current metadata evidence, not future admission

`final-integrated-metadata-forecast.json` reads only path/stat metadata. Its
current observed f4739b0a source has13,586 files /425,422,848 page-rounded bytes.
The dependency inventory has64,826 bodies /82aliases /8966parent directories.
Combined source/dependency directory pages44,961,792 +Git8MiB =53,350,400 bytes,
within a64MiB metadata allowance. Current TMPfree1,310,236,672 bytes would leave
20,787,200 bytes beyond full source plus Next128/shared8/tsbuildinfo16/Vite32/
metadata64/extra margin64/live floor512MiB. H7 consumption invalidates that
optimistic layout unless actual post-H7 measurements still satisfy it.

## Primary Next16.2.10 source findings

Installed `next/dist/build/index.js:457,514,538` keeps the lexical default output
pathname, `mkdir(...,{recursive:true})`, then cleans the directory contents.
`next/dist/lib/recursive-delete.js:112` starts with `readdirSync(dir)` and removes
children; it does not remove the top-level symlink itself. These Node operations
follow a directory link at their root argument.

Release source `crates/next-api/src/project.rs:1080–1108` creates a separate output
DiskFileSystem and joins the lexical node root. Filesystem `lib.rs:962–1088`
writes via `std::fs::File::create(full_path)` and creates parent directories, so
the OS can follow a parent output symlink. However `lib.rs:915–928` rejects
out-of-root links when its `read_link` path is used. This leaves a real native
read/resolve compatibility risk; source inspection alone cannot qualify the
whole production build. Source URLs/hashes are saved separately. No native or
Next symlink execution has run for this plan.
