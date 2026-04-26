# Phase 2: Web Viewer Shell + Format Support - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in `02-CONTEXT.md` — this log preserves the alternatives considered.

**Date:** 2026-04-25
**Phase:** 02-web-viewer-shell-format-support
**Areas discussed:** Upload flow, iPhone photos (HEIC), Top bar, Empty state

---

## Area selection

**Question:** Which areas of Phase 2 do you want to discuss?

| Option | Description | Selected |
|--------|-------------|----------|
| Upload flow you can see | Phase 1 found the old upload silently drops PDFs. Full polished rebuild vs. minimal fix. | ✓ |
| iPhone photos (HEIC) | HEIC isn't natively supported in Chrome/Firefox. JS decoder, server convert, or defer. | ✓ |
| Top bar — Done / Share / rename / recording dot | Where Done goes, what Share opens, where rename lives, recording dot in Phase 2. | ✓ |
| Empty state when no floors yet | What the viewer canvas + left rail show when a walkthrough has no floor uploaded. | ✓ |

User selected **all four** areas.

---

## Upload flow you can see

### Q1: How polished should the upload UX be in Phase 2?

| Option | Description | Selected |
|--------|-------------|----------|
| Full rebuild | Drag-drop zone, real progress bar, clear validation messages. (Recommended) | ✓ |
| Minimal fix | Keep the existing form, just make it work. | |
| Middle ground | Drag-drop + progress, generic error banners. | |

**User's choice:** Full rebuild.

### Q2: Where can you add a floor / replace the source?

| Option | Description | Selected |
|--------|-------------|----------|
| Inside the viewer too | "Add floor" / "Replace source" button + Home upload. (Recommended) | ✓ |
| Only at the home page | Same as today — go back to home to upload again. | |

**User's choice:** Inside the viewer too.

### Q3: How should the upload show progress?

| Option | Description | Selected |
|--------|-------------|----------|
| Real percentage bar | Bytes-uploaded vs total. (Recommended) | ✓ |
| Indeterminate spinner | Just a spinning indicator + "Uploading…". | |
| No indicator at all | Page sits until done. | |

**User's choice:** Real percentage bar.

### Q4: What does the user see if an upload fails?

| Option | Description | Selected |
|--------|-------------|----------|
| Inline banner with reason | Stays on page, shows why it failed, has a Retry button. (Recommended) | ✓ |
| Generic "Upload failed, try again" | One-line error, no specifics. | |
| Red toast that auto-dismisses | Modern but easy to miss. | |

**User's choice:** Inline banner with reason.

**Notes:** All four upload questions answered with the recommended option — clean go-ahead for a polished, visible upload rebuild that fixes the CONC-01 silent-drop bug as part of the rebuild.

---

## iPhone photos (HEIC)

### Q1: What should happen when you upload an iPhone HEIC photo?

| Option | Description | Selected |
|--------|-------------|----------|
| Just works — we render it | Lazy-loaded JS decoder. Original preserved. ~1 s slower first render. (Recommended) | ✓ |
| Auto-convert to JPG on upload | Keep original + JPG derivative. More storage + a conversion step. | |
| Defer — reject HEIC, ask for JPG | Phase 2 ships PDF/PNG/JPG only. | |

**User's choice:** Just works — we render it.

### Q2: Cap on upload size?

| Option | Description | Selected |
|--------|-------------|----------|
| 50 MB | Most multi-page PDFs + any phone photo. (Recommended) | |
| 100 MB | Generous; lets you upload very long PDFs. | ✓ |
| No cap | Whatever Supabase Storage allows. | |

**User's choice:** 100 MB.

**Notes:** User opted for higher size cap (100 MB) over the 50 MB recommendation — gives headroom for long PDFs.

---

## Top bar — Done / Share / rename / recording dot

### Q1: What does the 'Done' button do?

| Option | Description | Selected |
|--------|-------------|----------|
| Back to walkthroughs list | Returns to home (`/`). Acrobat-style. (Recommended) | |
| Mark walkthrough as 'completed' | Updates status field then navigates home. | |
| No 'Done' button — back arrow only | Drop the button. | |

**User's choice:** Other (free-text, substantive).

**User's notes:**
> "Remove the done, and I don't want a back arrow. What should happen is the user opens the app and they see a home screen where they can upload a PDF or an image or whatever to start working on a walkthrough. When they upload that, it should automatically open that in a new 'tab'. If they ever want to go back to the home, they can click on Home, which is essentially its own tab. Any other PDF or image they upload to become a new walkthrough is its own tab. That should be the case at least on the web version. That's how Drawboard PDF does it, so I want you to look into Drawboard PDF and see how they do it.
>
> They don't do it like that on the phone. On the phone, you go to the home screen, you upload whatever PDF you want, you do what you gotta do. When you select it, it opens up that PDF, and you have to go back to the home screen. There are no tabs. On the mobile version, you do not have tabs. On the web version, you have tabs. On the mobile version, you click your PDF, upload your PDF, upload your image, click your image; it opens it up, and then you have to go back to the home screen."

**Implication:** Phase 2 scope expands to include a tab-based web shell modeled on Drawboard PDF. Mobile keeps the existing non-tabbed Home → tap → open → back flow (this is reflected in Phase 4's responsibility and explicitly NOT undone). Drawboard PDF added as a researcher reference target. Three follow-up questions asked to lock down tab behavior.

### Q1-followup-A: Tab persistence on browser reload?

| Option | Description | Selected |
|--------|-------------|----------|
| Reopen the tabs you had open | Like Chrome "continue where you left off". (Recommended) | |
| Reset to just the Home tab | Fresh start every session. | |

**User's choice:** Other (free-text).

**User's notes:**
> "Similar to Chrome and Drawboard PDF, it should ask the user, 'Do you want to close all the tabs, or do you want them to open up when you reopen the [app]'"

(Input appears truncated but intent is clear: prompt the user on launch to choose.)

**Resolution:** On launch, prompt the user with a Chrome / Drawboard-style restore dialog: "Reopen the tabs you had open, or start fresh with just Home?"

### Q1-followup-B: If you click a walkthrough already open in another tab?

| Option | Description | Selected |
|--------|-------------|----------|
| Focus the existing tab | Standard browser behavior. (Recommended) | ✓ |
| Open a duplicate tab | Allows side-by-side. Risks edit conflicts. | |

**User's choice:** Focus the existing tab.

### Q1-followup-C: Tab close buttons (X)?

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, plain X on hover | Home tab also closeable. (Recommended) | |
| Yes, but Home tab is permanent | Walkthrough tabs get an X. Home stays put. | ✓ |
| No close buttons — right-click only | Cleaner; less discoverable. | |

**User's choice:** Yes, but Home tab is permanent.

### Q2: What does the 'Share' button do?

| Option | Description | Selected |
|--------|-------------|----------|
| Modal: invite by email + copy-link | Invite form + Copy-link option. (Recommended) | ✓ |
| Modal: copy-link only | Drops email invites. | |
| Navigate to a separate /share page | Heavier than a share action should be. | |

**User's choice:** Modal: invite by email + copy-link.

### Q3: Where does the rename live?

| Option | Description | Selected |
|--------|-------------|----------|
| Click the title in the top bar to edit inline | Title becomes input on click; blur saves. (Recommended) | ✓ |
| A small pencil icon next to the title | More discoverable; one extra icon. | |
| A 'Settings' menu (gear icon) with name + address | Roomier; hides rename behind a gear. | |

**User's choice:** Click the title in the top bar to edit inline.

### Q4: Recording dot in Phase 2 (audio doesn't ship until Phase 5)?

| Option | Description | Selected |
|--------|-------------|----------|
| Hide it entirely until audio ships | No dot in Phase 2; reappears in Phase 5. (Recommended) | ✓ |
| Show as grey 'Not recording' pill | Placeholder shape; could confuse. | |
| Show but disabled with tooltip | Most informative; most clutter. | |

**User's choice:** Hide it entirely until audio ships.

---

## Empty state when no floors yet

### Q1: When a walkthrough tab is open but has no PDF/image yet, what does the canvas show?

| Option | Description | Selected |
|--------|-------------|----------|
| Big drag-drop zone fills the canvas | Dotted-border box: "Drop a PDF or image here…". (Recommended) | |
| Centered upload card on dim background | Smaller card; less aggressive. | |
| Skip — you can't open a tab without a file already | Force upload first on Home; tab only opens once a file exists. | ✓ |

**User's choice:** Skip — you can't open a tab without a file already.

**Implication:** New walkthroughs are created AND open their first tab in a single Home-upload action. The canvas-empty state is unreachable for newly-created walkthroughs. Brownfield 0-floor walkthroughs (created by the broken legacy upload — observed in CONC-01 RESULTS) are an open question — captured in CONTEXT.md Deferred Ideas as "decide during Phase 2 planning."

### Q2: What about the left rail (the floors list) when the walkthrough has no floors yet?

| Option | Description | Selected |
|--------|-------------|----------|
| Hidden until first floor exists | Canvas takes full width; rail appears with first floor. (Recommended) | ✓ |
| Visible but empty with a hint | "No floors yet — upload to add one". | |

**User's choice:** Hidden until first floor exists.

**Notes:** Useful as a fallback for the brownfield-orphan case, even though canvas-empty state shouldn't happen for newly-created walkthroughs.

---

## Claude's Discretion

The user explicitly or implicitly left these to Claude to decide during planning / implementation:

- Continuous-scroll page rendering — virtualized vs render-all (default: virtualize once page count > ~10).
- Zoom min / max bounds (must support `+`, `-`, fit-page, fit-width per VIEW-09).
- Auto-save debounce timing (probably 500–1000 ms).
- Floor thumbnail rendering strategy — `react-pdf` `renderToCanvas` client-side vs server-side rasterization.
- Tab visual styling, density, and Home-tab pinned-ornament.
- `localStorage` shape for tab persistence across sessions.
- Modal library / pattern for Share modal — no new heavyweight deps.
- How `/walkthroughs/[id]` composes with the tab shell on Next 16 (parallel routes vs client-side tab manager) — researcher reads Next 16 docs first.

## Deferred Ideas

Captured during discussion but explicitly NOT scoped into Phase 2:

- Brownfield 0-floor walkthroughs cleanup — decide during Phase 2 planning; possibly fold into CONC-04 in Phase 6.
- Tabs syncing across browser windows / devices — out of scope.
- Tab right-click context menus — Drawboard has them; we don't need them.
- Pen + highlighter actual drawing (DRAW-01..03) — v2.
- Notes drawer (NOTE-01..02) — Phase 3.
- Conflict UI / version-aware sync — Phase 5.
- Real-device PDF render perf testing — Phase 6 demo gate.
- Mobile tab UX — explicitly out of scope (mobile = no tabs, ever, per user).

---

*Discussion log generated 2026-04-25.*
