# Walkthru AI audit notes

Auditor pass, 7 Dec 2026. Notes only. No product code. No PR.

**Key:** no `OPENAI_API_KEY` in this VM. Did not hunt in any account. Proof is the real cleanup / split / summary functions run on made-up construction speech, plus code review of the providers.

Walkthru has **no in-app voice commands**. Recording is ordinary audio. Speech-to-text and Summary are server jobs after you press **Transcribe**.

## What is in Walkthru

| Feature | Default model | Prompt / parse | Timeout | Cost |
| --- | --- | --- | --- | --- |
| Cloud STT | OpenAI `gpt-transcribe` first if keyed, then Deepgram `nova-3`, then AssemblyAI `universal-2` | Optional hint prompt from node names (~700 chars). JSON `text`; line times only from whisper-1 or an optional diarize pass | OpenAI 5 min, Deepgram 2 min, AssemblyAI up to 10 min | gpt-transcribe $0.0045 / audio min |
| Local STT | whisper.cpp CLI | plain text, no line times | 30 min | $0 |
| Polished transcript | **not a model** | `cleanTranscriptText` + find/replace rules (Verkada, etc.) | sync | $0 |
| Summary / action items | Gemini `gemini-2.5-flash` (temp 0.1) or OpenAI `gpt-6-luna` `/v1/responses` with JSON schema, or Ollama `qwen3:8b`, else heuristic fallback | Zoom-style JSON in `meetingIntelligencePrompt` | Gemini/OpenAI 60 s. **Ollama: none** | OpenAI notes ~$0.10 / $0.50 per million tokens |
| TTS | job row only | no provider, no playback UI | — | — |

Junk handling: empty STT text is a failed job. Bad Summary JSON falls through the chain and then `buildFallbackMeetingIntelligence` (first two sentences). The Summary tab does not say that the AI failed. Prompt injection in the transcript is wrapped in `BEGIN_UNTRUSTED_TRANSCRIPT_JSON`.

Line times: `gpt-transcribe` has none. The extra diarize pass is **off** unless `WALKTHROUGH_OPENAI_TIMING_MODEL=on`, and it is skipped after 5 minutes of audio. Default path uses even spread (`buildEvenTranscriptCues`).

Already closed (do not refile): #539 / #569 decimal split on Audio lines, #538 overlapping speakers, #629 summary past timeout, #631 Deepgram cue jump.

## Pass 1 report

Covered: OpenAI/Deepgram/AssemblyAI STT, polished cleanup, Summary (Gemini/OpenAI/Ollama/fallback), TTS stub (no UI). No live OpenAI key.

Issues filed (label `audit`):

- https://github.com/IsaiahCalvo/Walkthu/issues/796 — Polished deletes “like” / “kind of” (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/793 — even line times, tap jumps wrong (high)
- https://github.com/IsaiahCalvo/Walkthu/issues/794 — silent wrong fallback Summary (medium)
- https://github.com/IsaiahCalvo/Walkthu/issues/795 — Zoom-style Summary prompt (medium)
- https://github.com/IsaiahCalvo/Walkthu/issues/797 — Ollama notes have no timeout (medium)

## Recommendations (move off OpenAI later)

- **Speech to text:** local Whisper-class (`whisper.cpp` is already wired) with a construction hint list (node titles, sheet names, device brands). Keep Deepgram as the cloud fallback for long files. `gpt-transcribe` is not needed if local Whisper + Deepgram cover accuracy and length. Smallest that would do the job: `whisper-large-v3-turbo` or `distil-large-v3` on CPU/GPU in the worker.
- **Line times:** always take them from the STT engine (Deepgram utterances, Whisper segments). Never invent even spread for seeking. Deterministic.
- **Polished transcript:** keep the Verkada-style find/replace list. Drop “like” / “kind of” / “you know” from the filler list, or only strip them at the start of a sentence. No model.
- **Summary / action items:** replace the Zoom prompt with a construction schema: rooms, devices, issues, owners, next steps. Prefer **no model**: sentence split that respects `Rev. A` / `No. 12` / `4.2`, plus action lines that match “need to / should / follow up / replace …” anywhere in the sentence, not only at the start. If a model stays, smallest: `qwen3:8b` local with `format: json`, temperature 0, 60 s timeout. Gemini Flash is enough in the cloud; `gpt-6-luna` is not required.
- **Voice commands:** still not built. When they are, use a grammar, not a chat model.
- **TTS:** not shipped. If it is, device speech is enough.

## What is next

- If a key appears later: accents, generator noise, 20+ minute walks, “Door 4.2”, “310H-R1409”, “Rev. A”.
- Confirm whether production sets `WALKTHROUGH_OPENAI_TIMING_MODEL` or `WALKTHROUGH_LOCAL_LLM_URL`.
- TTS is still a job with no speaker; leave until a playback UI exists.
