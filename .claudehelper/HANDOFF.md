# Handoff — Phase 03 wrap-up → Phase 03.5 scoping

**Last session:** 2026-04-29
**Branch:** master
**HEAD:** 720c928 (`wip: phase-03 paused at plan 9/9 task 2`)
**Status:** Phase 03 functionally complete (1 task remaining — see below). Phase 03.5 ready to scope.

## What just got resolved

- Pin focus-outline / "blue ring turns white on spacebar-hold" — **CONFIRMED FIXED** by user. Update `.planning/HANDOFF.json` task 16 to `done`.
- Open question: phase numbering for the Notes Editor + Popup Polish work. **DECIDED: Phase 03.5** (decimal insert before mobile parity). Reasoning: directly extends Phase 3's TipTap + popup work; mobile parity in Phase 4 should mirror final web shape, not a moving target.

## Phase 03.5 — Notes Editor + Popup Polish — locked decisions

User answered the 5 substantive open questions from the prior handoff:

1. **No "Layout" toolbar tab.** Alignment merges into the formatting cluster (bold/italic/underline/strike/align). Horizontal alignment (left/center/right/justify) on regular paragraphs; vertical alignment (top/middle/bottom) only when cursor is inside a table cell.
2. **Drawing — no paid extensions.** Try `radans/tiptap-drawio-extension` first (MIT, free, uses public diagrams.net embed). Caveat: only 31 stars, no published releases — wrap behind a feature flag, fall back to a custom canvas pen/highlighter/eraser if it gets flaky in real use. If neither works dependably, ship without drawing rather than ship something janky.
3. **Default popup view = stage 2 of mockup B.** See `.claudehelper/popup-mockup-B.html`. Compact card with title input + a row of 4 action icons (notes / audio / media / delete). NO forced title — empty title falls back to the existing auto-name (e.g. "Node 7"). Popup grows section-by-section as content is added (notes section appears once notes exist, audio section appears once audio is recorded/uploaded, etc.).
4. **Images = block-level, resizable.** Paste / drop / upload via Supabase. No inline (emoji-sized) variant.
5. **Highlighter = two things.** (a) Real text highlight via TipTap `<mark>` extension for prose. (b) Pen-stroke drawing tool with adjustable opacity slider — at low opacity it acts as a highlighter on the canvas.

## Other Phase 03.5 scope (carried from prior handoff)

- Marks: bold, italic, underline (install `@tiptap/extension-underline`), strikethrough.
- Lists: bullet (dot, dash); numbered (1, A, a, I, i — extend BulletList/OrderedList with a `listStyle` attribute); interactive checklists (`@tiptap/extension-task-list` + `@tiptap/extension-task-item`).
- Rich tables: `@tiptap/extension-table*`. Toolbar swaps to Table loadout when cursor enters a table.
- Inline video on web AND mobile.
- Toolbar contextual loadouts: Default / Table / Draw with Done buttons.
- Compact-when-empty popup mode → handled by the stage-2-default decision above.

## Phase 03 leftover (do this in 03.5 wrap or fold into 03 close)

- Walk user through the remaining 17 of 19 manual UI checkpoints in `.planning/phases/03-web-pin-layer-popup-sidebar-notes-drawer/03-VERIFICATION.md`.
- Strip diagnostic console.log statements at phase-close: `[pin:*]`, `[popup:*]`, `[diag:*]`, `[notes:*]`, `[tiptap:*]`, `[popup:portal-root]`, `[popup:scale]`. Keep them while live verification is ongoing per `feedback_debug_when_asking_test.md`.
- Write `03-RECONCILIATION.md` per project GSD discipline rules.
- Run `gsd-verifier` agent and `gsd-code-review` skill.
- Mark Phase 3 complete via `phase.complete 3` and update ROADMAP / STATE.

## Mockups

- `.claudehelper/popup-mockup-A.html` — full popup with placeholder rows (current behavior, REJECTED).
- `.claudehelper/popup-mockup-B.html` — three states: tiny pill / compact icon row / full structured popup. Stage 2 = the new default.

## How to resume in a fresh session

1. `/clear`
2. Read this file.
3. Read `.planning/STATE.md` and `.planning/HANDOFF.json`.
4. Run `/gsd-add-phase` to slot Phase 03.5 into ROADMAP.md (or `/gsd-insert-phase 03.5` if that's the right command for decimal inserts).
5. Then `/gsd-discuss-phase 03.5` — most context is already locked, but discuss-phase will flush out remaining gray areas (toolbar layout, contextual swap mechanics, drawing-extension fallback strategy, image-resize handle UX).
6. Then `/gsd-plan-phase 03.5`.

## Phase 03.5 scope NOT to drift into

- Mobile parity (Phase 4 owns).
- Audio sync engine + uploads (Phase 5 owns).
- Public share / billing / multi-tenant polish (out of scope per PROJECT.md).
- The 6 deferred items in `.planning/STATE.md` "Deferred Items" table.
