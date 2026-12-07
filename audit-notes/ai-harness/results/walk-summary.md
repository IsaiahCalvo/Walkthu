# Rule-based Walkthru Summary vs current prompt shape

Scratch only. Three made-up walks. No live Gemini/OpenAI.

Current prompt JSON: `summary`, `talkingPoints`, `sections[{title,kind,body,items}]`, `actionItems[{owner,title,due,evidenceQuote}]`, `nextSteps`, `documentJson`.
Required Zoom sections: Key Outcomes, Decisions Made, Open Questions, Action Items, Next Steps, Transcript Notes. Adaptive extras include Marketing Strategy.
Fallback today: first two sentences as the summary; action items only if the sentence **starts** with follow up / replace / confirm / …; `split(/(?<=[.!?])\s+/)` breaks `Rev. A`.
Rule path: same keys. Adds Rooms / Devices / Issues. Follow-ups match those verbs **anywhere**. Sentence split keeps `Rev. A`.

## w1 — Level 2 doors, 12 minutes

Transcript: “We're on level 2 by the east stair. Door 4.2 closer is missing, need to replace the lock. 310H-R1409 reader is kind of loose. Confirm power at door D-117 with Maria tomorrow. Rev. A drawings still show the old strike. Like we said, Door 4.2 needs a closer before turnover.”

| | fallback (current, no model) | rule-based scratch |
| --- | --- | --- |
| summary | We're on level 2 by the east stair Door 4.2 closer is missing, need to replace the lock | Walked level 2, east stair. 3 issues: missing; loose; still show the old. 3 follow-ups. |
| action items | 1: Confirm power at door D-117 with Maria tomorrow | 3: Door 4.2 closer is missing, need to replace the lock / Confirm power at door D-117 with Maria tomorrow / we said, Door 4.2 needs a closer before turnover |
| rooms | (none as a field) | level 2, east stair |
| devices | (none as a field) | Door 4.2, 310H-R1409, D-117 |
| issues | (none as a field) | missing; loose; still show the old |
| filler eats like/kind of | like=true kind_of=true | fillers stripped only around issues, not from evidence quotes of “kind of loose” if we keep the raw sentence |
| Rev. A split | Rev. | A drawings still show the old strike. | kept as one sentence if present |

## w2 — Cameras and VAV, 8 minutes

Transcript: “CAM-12 on the second floor is mounted but we should check CAM-12 tomorrow after the lift. VAV-12 on floor 2 is noisy. Follow up on Rev. A for the mechanical penthouse. No action on AP-3. Um, D-118, uh, no damage.”

| | fallback (current, no model) | rule-based scratch |
| --- | --- | --- |
| summary | CAM-12 on the second floor is mounted but we should check CAM-12 tomorrow after the lift VAV-12 on floor 2 is noisy | Walked second floor, floor 2, mechanical penthouse. 2 issues: noisy; no damage. 2 follow-ups. |
| action items | 1: Follow up on Rev | 2: CAM-12 on the second floor is mounted but we should check CAM-12 tomorrow after the lift / Follow up on Rev A for the mechanical penthouse |
| rooms | (none as a field) | second floor, floor 2, mechanical penthouse |
| devices | (none as a field) | CAM-12, VAV-12, AP-3, D-118 |
| issues | (none as a field) | noisy; no damage |
| filler eats like/kind of | like=false kind_of=false | fillers stripped only around issues, not from evidence quotes of “kind of loose” if we keep the raw sentence |
| Rev. A split | Follow up on Rev. | kept as one sentence if present |

## w3 — Spanish mix, 6 minutes

Transcript: “Puerta D-117, lector sí. Cables jalados sí en D-117. Revisión A, puerta cuatro punto dos still open. Need to replace the lock at Door 4.2. Confirm power at door D-117. Smoke detector 4 third floor tested.”

| | fallback (current, no model) | rule-based scratch |
| --- | --- | --- |
| summary | Puerta D-117, lector sí Cables jalados sí en D-117 | Walked third floor. 2 issues: Cables jalados; still open. 2 follow-ups. |
| action items | 1: Confirm power at door D-117 | 2: Need to replace the lock at Door 4.2 / Confirm power at door D-117 |
| rooms | (none as a field) | third floor |
| devices | (none as a field) | D-117, Door 4.2 |
| issues | (none as a field) | Cables jalados; still open |
| filler eats like/kind of | like=false kind_of=false | fillers stripped only around issues, not from evidence quotes of “kind of loose” if we keep the raw sentence |
| Rev. A split | no | kept as one sentence if present |

## Shape check

- Rule output uses the **same top-level keys** as `MeetingIntelligence`, so a later swap does not need a new parser.
- Construction meaning (rooms, devices, issues, follow-ups) is missing from the Zoom prompt and from the fallback.
- w2 “We should check CAM-12 tomorrow” is an action on the rule path and **not** on the fallback (verb is not at the start).
- w1 “Follow up on Rev. A drawings still show…” is split by the fallback into “Follow up on Rev.”.
- Owners/dates: rule takes `with Maria` and `tomorrow` / `before turnover`; fallback leaves owner and due null.
