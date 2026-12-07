# Probe 1 — Walkthru vs Survey at 390×844 and 430×932

7 Dec 2026 ~11:08 UTC. Local stacks only. Vault/e2e testers. No live sign-in.

Survey Vite `127.0.0.1:5199` `/mobile`, SHA `ae1e379e`. Walkthru Expo web throwaway on `e2712a0f` (never pushed). Spec: `audit-notes/one-mobile-app.md`.

Pairs: Survey left, Walkthru right. `qa-evidence` `evidence/audit-mobile/pass5/compare/`.

430 is the same chrome as 390, stretched. No extra breakpoint between these two phone sizes.

## Screen table

| Screen | Same? | Differences (layout / naming / icon / gesture / nav) | Spec winner | Issue |
| --- | --- | --- | --- | --- |
| Sign-in | no | Survey: Welcome back dialog, email+password, Sign in 350×44, Google, SSO, Create account. Walkthru: marketing copy, Google + Microsoft 50 px, **no email**, no SSO. | Dark sheet + email on screen | #790 |
| Home | chrome yes, actions no | Both: Documents title, search, Last edited, avatar 28×28, tabs Documents/Projects/Templates 48 px. Survey primary **Upload** 78×28 blue. Walkthru **+ New** 63×28 coral + offline banner. Survey has Select (44). Survey ⋮ on each row. | + New, offline banner, hits ≥44 | **new** Upload vs New; sizes #823 / #2168 |
| Projects | no | Survey: **+ New project** 105×28, member chips, drag handle. Walkthru: search-only, row + chevron, **no New**. | Survey list + New project 48× | #787 |
| Templates | no | Survey: editable **+ New template**. Walkthru: “Edit … on the web”, chevron, no New. | Survey editor | #789 |
| Account | placement yes, contents no | Both open from avatar. Survey: Archive / Settings / Sign out / build `ae1e379`. Walkthru: Settings / Sign out / `0.2.0`. **No Archive.** | Survey contents | **new** Archive |
| Settings | no | Survey sheet: General / Annotations / Connected services / Subscription / Crash / Privacy. Walkthru full-screen: Account, **Sync now**, About, Sign out, Delete. | Survey sections + Sync now | #784 |
| Plan | no | Survey: zoom − / + (28), share, unlabeled 28 px rail (Pan, Rect, Draw, Shapes, Text, Measure, Insert), dock Spaces 30 / Pages / globe 30. Walkthru: page pill, Sync, unlabeled 28 px rail (Select, Nodes, Draw, Photo, Notes, All nodes), **Worn tracker** bar, dock Notes 30 / No category / **Record** 82×30. | Record + labelled 44 rail + Survey zoom % | Record #2203; rail #823/#2168; zoom #802; **new** Worn tracker |
| Notes | no | Survey: Text / Callout flyout, 1 pt / Solid / Aa (22×20). Walkthru: bottom **Notes** sheet, textarea, Add note 40 px, Paste/Copy. | Walkthru sheet (thumb-type on a ladder) | **new** Notes |
| Capture | no | Survey: Insert → Camera 28 px left rail. No Record. Walkthru: Photo 28 px + **Record** on right of dock. Fake camera dialog still does not open. | Record in thumb zone + Camera | #2203 / camera leftover |

## 390 vs 430

No layout change. Hits, names, and icons match. Extra width goes to search fields and row cards. Do not treat 430 as a tablet breakpoint (see probe 7).

## Already owned (not re-filed)

Sign-in #790. Settings #784. Templates #789. Projects / hand-off #787. Draw tools #786. Pin/Node #785. Zoom % #802. Hits #823 / Survey #2168. Globe dock Survey #2203. Arch #788. Pinch #2170. Tablet #842 / #2191. Palm #841. PWA #2192. Sun #2169 (this run rendered Survey dark navy at the same SHA; color-scheme not forced light).
