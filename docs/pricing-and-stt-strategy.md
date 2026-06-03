# Pricing And Speech-To-Text Strategy

This is the repo-owned summary of
`/Users/isaiahcalvo/Downloads/Walkthrough Pricing and STT Strategy.html`.

## Pricing Contract

| Plan | Price | Included limits |
| --- | --- | --- |
| Free | $0 | 2 active walkthroughs, 1 template, 2 GB storage, 60 cloud transcription minutes/month, 30 minutes max per transcription |
| Pro 50 | $9.99/month | 50 cloud transcription hours/month, 2 hours max per transcription |
| Pro 75 | $14.99/month | 75 cloud transcription hours/month, 2.5 hours max per transcription |
| Pro 100 | $19.99/month | 100 cloud transcription hours/month, 3 hours max per transcription |
| Pro 150 | $24.99/month | 150 cloud transcription hours/month, 3 hours max per transcription |
| Enterprise | $20/user/month | Minimum 3 seats, contract/unlimited cloud transcription, dynamic AI metered separately |
| Developer | Internal only | Paid gates unlocked without Stripe |

Free includes a small cloud allowance. Explicit offline mode is local-only and
must never call paid cloud speech-to-text APIs.

## Provider Contract

- Auto mode uses cloud transcription first when the account and quota allow it.
- Deepgram Nova-3 is the primary cloud speech-to-text provider.
- AssemblyAI Universal-2 is the cloud fallback and QA comparison provider.
- Keep `WALKTHROUGH_ASSEMBLYAI_COMPARE=false` by default. Set it to `true`
  only for QA runs with an approved spend budget; Deepgram remains canonical
  while AssemblyAI comparison evidence is saved separately.
- OpenAI is not a speech-to-text fallback.
- Offline mode uses local Whisper and never calls cloud providers.
- Whisper Turbo is the recommended local model. Apple Silicon local runs should
  use MPS through `WALKTHROUGH_WHISPER_ARGS`.
- Raw audio, raw transcript, and cleaned/corrected transcript must stay separate.
- Do not silently merge different provider outputs.
- For local transcription on files over 10 minutes, show this warning:
  `Local transcriptions take noticeably longer than cloud transcriptions for files over 10 minutes. Consider upgrading for faster and more accurate results.`

## Agent Notes

Use `docs/linear-agent-ready-issue-template.md` before assigning work to agents.
Keep pricing, provider adapters, server actions, worker output, schema/RLS, and
UI copy in separate work slices unless one issue explicitly owns all of them.
