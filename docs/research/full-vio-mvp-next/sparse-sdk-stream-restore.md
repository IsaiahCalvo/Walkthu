# Bounded sparse SDK restore implementation

The current checkpoint is **31/31 authored controls PASS**, tool0, complete
Bash0.881s. Controls plan57d18675298fb24e504922fea2f796525b29b61f48de27571072f90e03f7b70c
held all9 pins, OOM0 and owned group absent. Summed supervisor/child RSS59,539,456B
stayed within64MiB; source+fixtures708,152B stayed within8MiB. Safe publication
3064c17634301dbc75a911bdf274bf828bf0e6c28857fd8cb755e4fd4cadcbbe is in
`sparse_restore/results/actual31-v2/`. Actual28 and its source remain preserved.

The new `experiments/full-vio-mvp-next/sparse_restore/` implementation can consume
each exact official ZIP as a forward-only stream, write logical files sparsely,
and refuse eligibility until the entire package/SDK closure passes. The writer,
stream parser and closure verifier passed **28 authored controls**, tool0,
complete Bash0.458s, at local commit `b1adcea9`. No SDK/AVD/image or network body
was read, no JVM/compiler ran, and no old data was modified or deleted.

The28 controls plan SHA256 is
`fe25a1b469beb41e49df86e4748d16e1e9406724c6dc8e3ac3555a8d1ace5d5c`.
All9 pins held before/after, OOM0 and owned group absent. Summed
supervisor/child RSS high-water was27,045,888B within64MiB; source plus fixture
logical bytes554,557 and fixture allocation221,184 stayed within8MiB. This is
not continuous/global RSS evidence or a claim of actual SDK allocation savings.
Exact proof/source-investigation metadata are in `sparse_restore/results/actual28-v1/`.

## Source and algorithm

`sparse_sdk.py` writes only into a fresh canonical private tree. Directory-FD
walks use O_DIRECTORY/O_NOFOLLOW, and files use exclusive no-follow creation.
Every decoded byte contributes to the expected logical SHA/size. Only blocks
verified all-zero are skipped using seek; ftruncate preserves trailing zeros
and exact logical length. Nonzero blocks are written unchanged. Mode comes from
the pinned434-file manifest, with size/hash/rights rechecked across the full
tree. Allocated blocks are measured; overruns retain a failed partial tree.

`stream_zip32.py` uses bounded stdlib struct/zlib/hashlib/binascii operations.
It never seeks the input or retains a complete compressed archive. It validates
stored/deflate members, optional descriptors and CRC, then local/central offsets,
flags, sizes, modes, member closure and EOCD at actual EOF. Full compressed
SHA256 and publisher SHA1 must match the exact primary-source plan. Encryption,
ZIP64, multidisk, unsupported versions/methods, unsafe paths, duplicate names,
symlinks/special modes and unknown directories fail closed. Writes are provisional
until all archives and all434 exact logical files agree; failed or partial trees
cannot reopen into eligibility. Subsequent payload/mode/closure changes refuse.

The existing stdlib ZipFile reader seeks for EOCD/central metadata. The cached
JDK ZipInputStream implementation supports forward descriptor/CRC processing but
stops before central-directory audit; it alone does not establish this closure.
Its audited source SHA is29b6ebf18e23a9052c097c3e7154c6d188b6870639ffd9d39419862bd5774916.
No JDK code was copied or compiled. The new MIT framing is authored around the
ZIP32 format and stdlib primitives. Actual official archive header compatibility
has not been tested; unsupported valid formats remain an honest possible refusal.

The metadata-only official plan partitions the prior verified inventory into
12 platform-tools +398 emulator +24 AOSP35x86_64 files, preserving all434 logical
hashes,2,703,224,655 bytes and original rights. It keeps official archive lengths,
prior SHA256/publisher SHA1 and Android SDK license identity. Full Google SDK
distribution is not relabeled MIT/BSD. Source data remains at official sources;
no private hostedActions or paid service is involved.

## Later executable restore and remaining gates

`restore_official.py` is disabled without explicit `--execute`, exact plan SHA,
separate exact root-grant SHA, fresh NEW prefix and reviewed royalty-free SDK
license identity. It only accepts exact official HTTPS URLs/lengths without
redirects. It never boots Android, restores a pending AVD, alters source registries
or turns SDK source verification into native/physical qualification.

CLI additions after actual28 add runtime source pins, measured64MiB process RSS
high-water checks, post-read deadlines and a distinct positive future immutable
warm-source budget. Root subsequently granted one64MiB/45s slot for31 controls;
after actual PASS the lease was released and all further runtime held. The
metadata generator's earlier v2 attempt failed on built-in zlib having no
`__file__`, writing no new plan. That failure and unsealed-source/hash/timing
limits are retained. The corrected factory records module origin/Python identity,
without inventing an extension path or full transitive DSO attestation.

The metadata-only official plan is now
`af29030f59596fa3348d3995c26c3f153000e9981eab0d85f5371f72597e9905`, preserving434
entries and pinning the three execution modules plus Python. New tests prove
CLI default cannot touch network/root, altered runtime pins refuse, and the
SDK+guest+separate-warm+inside-floor boundary/no-double-charge math holds. These
are authored proofs, not official-archive or whole-network-CLI qualification.
The old browser-phase controls plan e91c3a15... is retained UNRUN. Actual31 used
full-gate3GiB+viewer64MiB as other growth, own64MiB separately and inside1GiB;
its measured baseline was11,488,104,448B. No later full-gate result is claimed.

For a future large attempt, root must separately review all source/plan pins,
exact archive/license identities, observed disk and nonreclaimable memory, clock
and stage budgets, source allocation abort cap and the complete SDK+guest+new-warm
forecast. A source-owned allocation abort cap may bound a measurement attempt;
it does not promise that a complete SDK fits. Initial remaining allocation is
charged; once bytes are present their measured allocation is already in the
baseline and is not charged twice. No successful saving may be assumed from
ZIP compression, logical file length, these tiny fixtures or missing old files.

The existing inside-global1GiB floor/strict15GiB, independent workspace128MiB,
full TMP1,532,596,224B forensic reserve and all future native/guest checks remain.
The future warm source is separately missing/unqualified and needs a distinct
independently booted, closed and hashed proof; a pending forensic copy cannot
substitute. Actual SDK acquisition is not authorized by this implementation or
the old failed guest grant. No large attempt occurs until browser/full-gate
completion and a fresh joint root admission.

The later command shape is executable once root supplies an exact authorized
grant matching `sparse_restore/root-grant.template.json` and a safe NEW root:

```sh
python -B experiments/full-vio-mvp-next/sparse_restore/restore_official.py \
  --execute --plan /absolute/path/official-plan.json \
  --plan-sha256 af29030f59596fa3348d3995c26c3f153000e9981eab0d85f5371f72597e9905 \
  --root-grant /absolute/path/new-root-grant.json --root-grant-sha256 EXACT_REVIEWED_SHA256
```

The template has authorizationfalse and unknown source/warm allocation bounds,
so it refuses actual execution. It promises neither a complete SDK within its
abort cap nor any native/physical qualification.
