# Probe 18 — Walkthru STT hint cap + Summary 120k cap

Spend **$0**. Copied `walkWordHints` / `hintPrompt` / notes guard numbers. No live STT or Gemini.

## OpenAI hint prompt (the only engine that gets hints — #857)

Cap **700** chars of names after a 37-char prefix. List builder keeps **60** hints (categories first).

| walk | hints listed | in the OpenAI prompt | dropped |
| --- | --- | --- | --- |
| 54 short D-xxx + 5 categories | 59 | 59 | 0: — |
| realistic long titles | 55 | 31 | 24: first dropped **Door D-216 Level 2 East stair** |

Realistic prompt (722 chars) starts: `A site walk. Names that may come up: Door, Camera, VAV, Card Reader, Smoke Detector, Door 4.2, D-117, 310H-R1409, CAM-12 Level 2 East, VAV-12 penthouse, Von Dup…`

## Cloud Summary vs 3-hour STT cap

Per-request **120000** chars; per-day **300000**. 15 min speech ≈ **13500** chars (under). 3 h at 150 wpm ≈ **162000** chars (**over** 120k). A walk that used the 3-hour daily STT cap cannot get cloud notes: guard returns “Transcript is too long…”, then the Zoom fallback (#794).

w1 prompt (tiny): 414 chars. OpenAI schema still has `sections[].kind` as a free string.
