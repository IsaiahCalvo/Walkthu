# Walkthru Summary quality — 3 made-up walks vs rules

Spend **$0**. No live Gemini/OpenAI. Gold lists are door/room IDs, action items, owners, and dues spoken in `walks.json`.

| field | product fallback | rule extractor |
| --- | --- | --- |
| ids | 2/9 (22%) | 9/9 (100%) |
| rooms | 0/6 (0%) | 6/6 (100%) |
| actions | 3/7 (43%) | 7/7 (100%) |
| owners | 0/1 (0%) | 1/1 (100%) |
| dues | 0/3 (0%) | 3/3 (100%) |

Fallback never sets `owner` or `due`. Mid-sentence “need to replace” / “we should check” are dropped. `Rev. A` still splits.

## w1 — Level 2 doors, 12 minutes

Transcript: “We're on level 2 by the east stair. Door 4.2 closer is missing, need to replace the lock. 310H-R1409 reader is kind of loose. Confirm power at door D-117 with Maria tomorrow. Rev. A drawings still show the old strike. Like we said, Door 4.2 needs a closer before turnover.”

| | fallback | rule |
| --- | --- | --- |
| IDs | miss Door 4.2, 310H-R1409 | miss — |
| rooms | miss level 2, east stair | miss — |
| actions | miss replace lock, closer before turnover | miss — |
| owners | miss Maria | miss — |
| dues | miss tomorrow, before turnover | miss — |
| fallback actions | Confirm power at door D-117 with Maria tomorrow owner=null due=null |

## w2 — Cameras and VAV, 8 minutes

Transcript: “CAM-12 on the second floor is mounted but we should check CAM-12 tomorrow after the lift. VAV-12 on floor 2 is noisy. Follow up on Rev. A for the mechanical penthouse. No action on AP-3. Um, D-118, uh, no damage.”

| | fallback | rule |
| --- | --- | --- |
| IDs | miss CAM-12, VAV-12, AP-3, D-118 | miss — |
| rooms | miss second floor, floor 2, mechanical penthouse | miss — |
| actions | miss check CAM-12 tomorrow | miss — |
| owners | miss — | miss — |
| dues | miss tomorrow | miss — |
| fallback actions | Follow up on Rev owner=null due=null |

## w3 — Spanish mix, 6 minutes

Transcript: “Puerta D-117, lector sí. Cables jalados sí en D-117. Revisión A, puerta cuatro punto dos still open. Need to replace the lock at Door 4.2. Confirm power at door D-117. Smoke detector 4 third floor tested.”

| | fallback | rule |
| --- | --- | --- |
| IDs | miss Door 4.2 | miss — |
| rooms | miss third floor | miss — |
| actions | miss replace lock Door 4.2 | miss — |
| owners | miss — | miss — |
| dues | miss — | miss — |
| fallback actions | Confirm power at door D-117 owner=null due=null |

Same holes as #794 / #795. Not a new issue.
