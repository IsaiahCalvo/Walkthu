# AI bench

Grades Walkthru's AI steps on a made-up walk with known answers, through the
app's own code, so we can pick the cheapest model that still does the job.

1. `OPENAI_API_KEY=... npm run bench:ai:walk` speaks `walk-script.json` with
   OpenAI's voice into `out/walk.webm` and writes `out/truth.json` (when each
   line was said, when each Node was visited). About 2 cents, once.
2. `OPENAI_API_KEY=... npm run bench:ai` runs:
   - **Speech to words**: each transcribe model, with and without the walk's
     words as hints. Scores word errors, walk words spelled right, and how
     many lines land at the right Node with real line times versus the old
     even spread.
   - **Notes**: each notes model (and effort), graded by a smart model
     against the known action items, decisions, open question and Node facts,
     with every invented claim listed.

Flags: `--stt a,b`, `--notes a,b`, `--efforts none,low`, `--judge model`,
`--skip-stt`, `--out dir`. `out/` is not committed.
