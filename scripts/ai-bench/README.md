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

## Results, Dec 1 2026 (3.4-minute walk, 25 lines, 6 Nodes)

Speech to words:

| Model | Hints | Word errors | Walk words right | Lines at the right Node (even spread) | Cents |
| --- | --- | --- | --- | --- | --- |
| gpt-transcribe | no | 2.4% | 9/10 | 17/21 | 1.5 |
| gpt-transcribe | yes | 1.5% | 10/10 | 16/21 | 1.5 |
| gpt-4o-mini-transcribe | no | 2.1% | 9/10 | 17/21 | 1.0 |
| gpt-4o-mini-transcribe | yes | 3.0% | 9/10 | 17/21 | 1.0 |
| gpt-4o-transcribe-diarize | (none taken) | 9.2% | 5/10 | 21/21 (its own times), speakers 23/25 | about 2 |

gpt-transcribe answers `json` or `text` only: no line times (`verbose_json`,
`srt`, `vtt` and `diarized_json` are all refused). Only whisper-1 and the
diarize model give times, and both shut down Feb 26, 2027.

Line times from a second pass (`WALKTHROUGH_OPENAI_TIMING_MODEL=on`): the
diarize model gives the times and speakers, gpt-transcribe the words, and
plain code joins them (`alignWordsToTimes`):

| Timing pass | Hints | Word errors | Lines at the right Node | Start off by | Speakers | Seconds | Cents |
| --- | --- | --- | --- | --- | --- | --- | --- |
| diarize | no | 2.1% | 21/21 | 0.3 s | 2 | 86 | about 7 |
| diarize | yes | 1.5% | 19/21 | 1.2 s | 2 | 75 | about 7 |
| whisper-1 | yes | 1.2% | 5/21 | 25.5 s | 0 | 8 | about 3.5 |
| off (even spread) | yes | 1.5% | 16/21 | 4.0 s | 0 | 5 | 1.5 |

whisper-1's times drift across the walk's quiet gaps, so it is not offered.

Real audio (`npm run bench:ai:real`): a 21-minute AMI meeting (4 people, every
word's time and speaker marked by hand; `ami-truth.mjs` builds the key):

| Lines from | Words in the right time (within 1 s) | Line start off by | Words with the right speaker |
| --- | --- | --- | --- |
| Timing pass, diff-style join, lines up to 12 s | 99% | 1.0 s | 96% |
| Timing pass, diff-style join, no line cap | 99% | 0.9 s | 96% |
| Timing pass, old greedy join | 13% | 82.5 s | 57% |
| Even spread | 6% | 64 s | - |

The diarize model took 11 minutes for the 21-minute meeting (streamed; a
plain request is cut off at 5 minutes), about $0.02 a minute. That is why the
app runs it only on recordings up to 5 minutes for now.

A public 3.6-minute site survey (one person talking, YouTube) came out as 3
lines of about 70 s each before the 12 s line cap, so tapping a line jumped to
the start of a minute-long stretch. Lines now join only up to 12 s, and a line
still over 15 s splits at sentence ends. Spot check on that recording: 65% of
a line's words heard at its stated time, against 51% for the even spread. With
speaker labels, the notes caught its one action item and one open question;
from plain text they caught neither. Cost: 1.6 cents for the words, 6 cents for
the timing pass.

Notes (from the gpt-transcribe transcript with hints, graded by gpt-6.2-sol):

| Model | Effort | Action items | Owners | Decisions | Open question | Node facts | Cents |
| --- | --- | --- | --- | --- | --- | --- | --- |
| gpt-6-luna | none | 3/3 | 0/3 | 3/3 | 1/1 | 10/15 | 0.06 |
| gpt-6-luna | low | 3/3 | 0/3 | 3/3 | 1/1 | 9/15 | 0.08 |
| gpt-4.1-mini | - | 3/3 | 1/3 | 3/3 | 1/1 | 9/15 | 0.30 |
| gpt-5.4-mini | none | 3/3 | 1/3 | 3/3 | 1/1 | 12/15 | 0.58 |
| gpt-5.4-mini | low | 3/3 | 1/3 | 3/3 | 1/1 | 7/15 | 0.64 |

Owners are missing because the transcript has no speaker names. Luna leaves
them blank; gpt-4.1-mini guessed one wrong and made up due dates. Luna's
"invented" lines were true details the known answers leave out (one camera at
each end, the access point centered). Luna with no reasoning is the default.
