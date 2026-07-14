# Phase 0 STT Benchmark Runbook

Linear: KAL-38. Product contract: `docs/speech-to-text-architecture-prd.md`.
Lifecycle boundary: `docs/transcription-tts-lifecycle.md`.

## Current gate

KAL-38 is not complete. The repository now has a provider-neutral, secretless
planning/scoring/economics/report package, but the following external evidence
is still required:

1. At least 20 consented and redacted Walkthru-like recordings in an approved
   private location, including three over 30 minutes.
2. Human reference transcripts, timed cues, speaker labels for multi-speaker
   fixtures, and reference entities.
3. Provider credentials in an approved execution environment plus explicit
   privacy and spend authorization.
4. Measured provider/local runs and invoice-rate or provider-reported costs.
5. Explicit human profile, fallback, Free allowance, Pro/Enterprise
   entitlement, economics, and feature-flag signoff.

Do not mark KAL-38 Done, select a production provider, or update product/settings
claims until those gates pass.

## 2026-07-14 configuration audit

The audit inspected names/presence only; it did not print values.

- Current repo/app environment has Supabase/app configuration but no Deepgram
  or AssemblyAI key names.
- The current process has no Deepgram, AssemblyAI, or Whisper model variables.
- `ffmpeg`, `ffprobe`, `whisper-cli`, and `ollama` are installed locally.
- No local Whisper model is configured, so the installed binary is not a
  runnable Local Final candidate yet.
- No committed benchmark audio or approved reference set exists.
- Current cloud adapters reduce provider output to text. They do not expose the
  cues/speakers/confidence needed by this benchmark. Approved benchmark runners
  must export the private run-bundle contract directly; product adapter changes
  remain separate work.

`docs/pricing-and-stt-strategy.md` records the legacy Deepgram-first contract.
The later reconciled STT PRD explicitly makes provider/profile selection and
legacy entitlements non-contractual pending KAL-38. This benchmark therefore
tests candidates without assuming the winner.

## Safety boundary

The harness does not call providers, read credentials, upload audio, or discover
customer recordings. Provider invocation is deliberately outside this package.

Before any run, a human must confirm all of the following:

- each recording has benchmark consent;
- transcript, cue, entity, and metadata redaction is complete;
- the private storage location is approved;
- every paid candidate has a spend ceiling;
- provider data-retention/training settings are acceptable;
- the exact candidate/model/options and run matrix are approved;
- long-file execution is operationally safe.

Never use production customer audio merely because database access exists.
Never put audio, references, provider output, run plans, signed URLs, or secrets
in Git, Linear, PR comments, CI logs, or redacted artifacts.

## Files and contracts

Committed, non-sensitive inputs:

- `benchmarks/stt/config/phase0.json`: coverage thresholds, neutral product
  profiles, and current candidate hypotheses.
- `benchmarks/stt/schemas/*.schema.json`: versioned private/redacted artifact
  contracts.
- `benchmarks/stt/templates/*`: empty/pending starting points. They are not
  evidence.

Private inputs:

- Fixture manifest: opaque `private://` audio references, exact SHA-256,
  duration, source, conditions, speaker count, and consent/redaction confirmations.
- Reference set: human transcript, timed cues, speaker labels, entities and
  accepted aliases.
- Run bundle: one logical row per fixture/candidate. Retries remain inside that
  row so cost/failure accounting cannot double-count logical coverage. Every
  successful transcript also carries a human-reviewed list of hypothesis
  entity mentions; an empty list is valid only after explicit review.
- Economics scenarios: human-supplied prices, entitlements, fixed/other costs,
  and utilization rates.
- Signoff: pending until a named human records explicit decisions.

Generated redacted outputs contain IDs and metrics only. The redaction guard
rejects transcript/cue/path/audio-reference/request-id/raw-error fields and
private references before writing.

## Dataset construction

Use opaque fixture IDs. Keep source names, people, addresses, project names,
request IDs, and storage paths out of IDs.

The Phase 0 config enforces:

- at least 20 fixtures;
- quiet near-field, far-field room, construction/noise, multi-speaker, and
  domain-entity coverage;
- browser and mobile sources, including mobile `.m4a`;
- short, medium, and long duration bands;
- at least three files over 30 minutes;
- an over-60-minute file only when explicitly approved;
- consent and redaction on every fixture;
- exact SHA-256 identity for every approved audio file;
- reference cues for every fixture;
- speaker labels on multi-speaker references;
- reference entities on domain-entity fixtures.
- coverage for domain terms, names, addresses, quantities, room names, and
  device models.

Reference entities should separately label domain terms, names, addresses,
quantities, room names, and device models. Aliases must be human-approved
acceptable renderings, not guesses derived from provider output.

## Run protocol

1. Copy templates into an approved private location.
2. Populate the fixture manifest/reference set and run `validate`. Exit `2`
   means the inputs are valid but still incomplete; exit `1` means malformed.
3. Generate the deterministic private run plan with `plan`.
4. Review every `requiresSpendApproval: true` entry against the approved budget.
5. Execute the plan's deterministic `executionOrder`; it rotates candidate
   order across fixtures to counterbalance order effects. Do not run two
   candidates through the product fallback chain; each logical candidate must
   be isolated.
6. Record wall-clock time around the complete provider/local operation,
   including upload/poll/normalization. Record retries and fallback explicitly.
7. Capture total billable seconds and total cost for the logical run, including
   failed attempts/retries. Use `costBasis` to identify provider-reported,
   invoice-rate, measured-local-compute, or unknown cost.
8. Normalize provider output into the run-bundle schema. Hash provider request
   IDs if correlation is essential; never store raw IDs.
9. Have a reviewer label every domain term, name, address, quantity, room name,
   and device-model mention in each hypothesis transcript, including
   hallucinated mentions. Set `entityReviewConfirmed` only after this pass.
10. Record safe error codes only. Keep raw provider/log errors outside the bundle.
11. Record empty output, provider truncation, cue coverage, confidence scope and
   limitations, long-file warning visibility plus the private screenshot/log
   SHA-256, and memory/battery/install size where relevant.
12. Every attempted row must have positive wall-clock timing; explicit billable
    seconds and total cost (including zero); a non-unknown cost basis; and
    explicit confidence availability/limitations. Local rows also need memory
    and install-size evidence; device-local rows need battery evidence.
    Successful rows for an advertised capability need its evidence: nonempty
    cues, at least two output speaker labels on multi-speaker fixtures, and
    available confidence when advertised. Record a structured-output failure
    as a failure instead of treating a text-only partial response as success.
13. Re-run `validate`, then `score`. Preserve the private inputs for
   reproducibility under the approved retention policy.

The harness does not supply provider adapters because doing so would couple the
benchmark to secrets, billable calls, and current product routing. A runner may
be added later only in a separately approved work slice with a dry-run mode,
spend cap, provider-specific fixtures, and no customer-audio discovery.

## Scoring definitions

- WER: Unicode NFKC/case-folded word alignment; substitutions + deletions +
  insertions divided by human reference words. Long alignments use an expanding
  band; a capped boundary result is marked approximate.
- Entity metric: one-to-one exact normalized matching by entity kind between
  human-reviewed hypothesis mentions and reference canonical/alias phrases.
  Report true/false positives and negatives, precision, recall, F1, and entity
  error rate `(false positives + false negatives) / reference entities`.
- Timestamp metric: exact aligned cue words, with word boundaries evenly
  interpolated inside each cue; report median/p95 start/end absolute error and
  the fraction within the configured 1-second target.
- Speaker metric: exact aligned words after optimal one-to-one mapping between
  arbitrary provider and reference labels. More than 12 labels uses a marked
  greedy approximation.
- Runtime/RTF: wall-clock milliseconds divided by fixture duration.
- Cost/audio hour: total logical-run cost divided by attempted audio duration.
  Failed attempts and retries remain in economics.
- Truncation: explicit provider report first; otherwise final cue coverage below
  90% is suspected. Text-only output without cues is not assessable.
- Failure: `failed` and `timed_out` are quality/economic evidence, not missing
  rows. `skipped` is incomplete execution and should have a reason code.

Quality aggregates use successful runs. Failure rates and economics use all
attempted logical runs.

## Commands

See `benchmarks/stt/README.md` for full commands. Typical order:

```bash
node benchmarks/stt/cli.mjs preflight
node benchmarks/stt/cli.mjs validate --config ... --manifest ... --references ... --runs ...
node benchmarks/stt/cli.mjs plan --config ... --manifest ... --out ...
node benchmarks/stt/cli.mjs score --config ... --manifest ... --references ... --runs ... --out-dir ...
node benchmarks/stt/cli.mjs economics --report ... --scenarios ... --out-dir ...
node benchmarks/stt/cli.mjs report --report ... --economics ... --signoff ... --out-dir ...
```

Exit codes are deliberate: `0` ready/approved, `1` malformed/error, `2` valid
artifact written but evidence, economics, or signoff still blocked.

## Economics and decisions

Economics never invents prices, entitlements, fixed costs, or provider rates.
Every scenario must supply them, or the output remains blocked. Measured
candidate cost is used by default; an override is allowed only as an explicit
input and is labeled as such.

Review at 25%, 50%, 75%, and 100% entitlement utilization. Include provider,
retry/failure, local compute, storage/egress, support, and any other allocated
costs in the supplied scenario inputs. Free has no gross-margin percentage when
revenue is zero; report cost exposure instead.

Human signoff must explicitly choose or reject Cloud Standard, Cloud Premium
Best, and Local Final candidates; record fallback order, Free minutes, every
Pro entitlement/max-job limit, Enterprise policy, and feature flags. Pending or
incomplete signoff always produces `NOT APPROVED` and exit `2`.

Approval also verifies that each profile selection matches the candidate's
measured profile and has successful/cost evidence. Free economics must match
the selected Cloud Standard candidate, zero-dollar price, and allowance. Each Pro entitlement must
name a selected cloud candidate and match an economics scenario; local compute
cannot satisfy `includedCloudHours`. Selected
candidates and signed-off plans require 25/50/75/100% utilization rows.

## Acceptance mapping

- Reproducible secretless harness/config: implemented here.
- Redacted result/economics/report outputs: implemented here.
- Dataset coverage: blocked on approved private fixtures/references.
- Provider/profile recommendation: blocked on measured runs.
- Pricing and entitlement signoff: blocked on human decision.
- Product/settings docs: intentionally unchanged until signoff.
- Follow-up issues: create one per measured material failure/gap after results;
  do not fabricate gaps before evidence. KAL-36 remains downstream for the
  provider-neutral QA comparison implementation.
