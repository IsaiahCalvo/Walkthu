# Watch 2 — Walkthru STT robustness (hints)

Spend **$0**. No live STT. Product functions `walkWordHints` + `hintPrompt` run on a typical walk.

## What the walk would send

Categories + titles: Door, Cameras, Access points, Fire alarm, D-117, D-118, Door 4.2, 310H-R1409, CAM-12, IDF-2, 117, 4.2, 12, Room 12, Von Duprin 99, Lobby

**Kept (13):** Door, Cameras, Access points, Fire alarm, D-117, D-118, Door 4.2, 310H-R1409, CAM-12, IDF-2, Room 12, Von Duprin 99, Lobby

**Dropped (no letter):** 117, 4.2, 12

Product prompt (160 chars):

```
A site walk. Names that may come up: Door, Cameras, Access points, Fire alarm, D-117, D-118, Door 4.2, 310H-R1409, CAM-12, IDF-2, Room 12, Von Duprin 99, Lobby.
```

## Engines

| Engine | Gets walk hints? |
| --- | --- |
| OpenAI gpt-transcribe | yes — FormData prompt, 700 char cap |
| Deepgram nova-3 | **no** — listen POST body is raw audio only; input.hints unused |
| AssemblyAI universal-2 | **no** — transcript JSON has no word_boost / prompt; input.hints unused |
| local whisper.cpp | **no** — worker sets hints=[] when mode=offline; CLI buildWhisperArgs has no --prompt |

## Gaps

- Bare room numbers 117 / 4.2 / 12 are dropped (must contain a letter).
- Manufacturer names only if they are already a Node title (Von Duprin 99 kept; Schlage never added).
- Units (feet, volt, EMT) never appear unless a title has them.
- Deepgram + AssemblyAI + local whisper ignore the walk word list. Only OpenAI gets it.
- Offline / auto-fallback whisper is explicitly hints=[].

Same manufacturer gap as Survey #2205, plus three engines that never see the list.
