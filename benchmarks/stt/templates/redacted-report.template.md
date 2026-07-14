# Phase 0 STT Benchmark Decision Report

Status: NOT APPROVED — pending measured evidence and human signoff

## Evidence coverage

- Approved/redacted fixtures: `[fixture count]`
- Human reference transcripts: `[reference count]`
- Logical candidate/fixture runs: `[run count / expected count]`
- Long recordings over 30 minutes: `[count]`
- Approved over-60-minute recording: `[yes / no / not approved]`

## Candidate results

| Candidate ID | Product profile | Success rate | Weighted WER | Entity P/R/F1 | Entity error | Timestamp p95 | Speaker accuracy | Median RTF | Cost/audio hour |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `[measured candidate]` | `[neutral profile]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` | `[measured or unsupported]` | `[measured]` | `[measured]` |

## Failure and truncation evidence

| Candidate ID | Failed | Timed out | Retries | Fallbacks | Empty output | Suspected/reported truncation | Long-warning misses |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `[measured candidate]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` | `[measured]` |

## Economics

| Plan/scenario | Candidate ID | Utilization | Used hours | Revenue | Total cost | Gross profit | Gross margin |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `[approved scenario input]` | `[measured candidate]` | `[scenario]` | `[calculated]` | `[input]` | `[calculated]` | `[calculated]` | `[calculated]` |

## Human decisions

- Cloud Standard: pending
- Cloud Premium Best: pending
- Local Final: pending
- Fallback order: pending
- Free cloud allowance: pending
- Pro/Enterprise entitlements: pending
- Feature flags/rollout: pending

Do not paste audio references, transcript/cue/entity text, provider request IDs,
signed URLs, filesystem paths, raw provider payloads, or secrets into this
report. Generate the real report with `node benchmarks/stt/cli.mjs report`.
