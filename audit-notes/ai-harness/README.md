# Walkthru slice of the construction phrase set (audit)

Notes only. The full harness (ffmpeg mix, WER, Survey grammar) lives in the Survey repo `audit-notes/ai-harness/`. This folder keeps the shared `phrases.json` and the cost model so Walkthru notes stand alone.

Walkthru has no in-app commands. Score these lines against:

- `cleanTranscriptText` filler (`like` / `kind of`) — #796
- Summary `split(/(?<=[.!?])\s+/)` on `Rev. A` — #794
- Audio cue splitter on `Door 4.2` — #569 closed, still held together

Pass 2 ran that check with no live key. Live STT is the tester on Nightly.
