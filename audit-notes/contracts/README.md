# Walkthru deterministic AI contracts (audit drafts)

Notes only. Canonical copies also live in Survey `audit-notes/contracts/` on branch `audit/ai`.

| File | Call site | Product today | Draft pin |
| --- | --- | --- | --- |
| `walkthru-stt.json` | OpenAI / Deepgram / AssemblyAI / whisper.cpp | OpenAI prompt only | Hints on every engine |
| `walkthru-notes.json` | OpenAI `json_schema` / Gemini JSON | `sections[].kind` free string | Enum kinds |
| `manufacturer-hints.json` | STT prompt / keywords | Only if already a Node title | Shared 60-cap list |
| `replacement-map.md` | every cloud call | mixed Groq/OpenAI | rules vs 1–3B vs frontier + $/user/mo |

Survey Talk / Look / Live schemas: https://github.com/IsaiahCalvo/Survey/tree/audit/ai/audit-notes/contracts
