# Probe 7 — landscape 844×390 and tablet 768 / 1024

7 Dec 2026 ~13:11 UTC. Local stacks. Playwright `screen` = viewport so Survey `layoutMode` sees device width/height.

Survey rule: phone if **short side < 600**; desktop if both sides ≥ 600.

## Does it adapt or stretch?

| Size | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| **844×390** landscape (short 390) | **Phone chrome**, uses the width (tabs + list). `phoneMedia` true. | **Phone chrome**, uses the width. Worn tracker eats the plan (`#860`). Record stays. |
| **768×1024** | **Desktop** sidebar + file table + preview + Open file. `desktopMedia` true. | **Stretched phone**: Documents tabs, 28 px + New. |
| **1024×768** | **Desktop** (same as 768, extra Project column). | **Stretched phone** (same tabs, wider empty list). |

768 and 1024 match the 820×1180 split already owned: Walkthru `#842`, Survey `#2191`. Not re-filed.

Landscape is not a new layout — both stay the phone product and fill the long side. Spec: keep Record + 44 px tools; don’t let Worn tracker eat the sheet (`#860`). Survey landscape leftovers `#2131`–`#2134`.
