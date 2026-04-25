# Walkthrough

## What This Is

A mobile-first walkthrough capture system. The user uploads a floor plan or
overhead image on the web, then walks a real site with their phone — recording
continuous audio, dropping pins on the plan, and capturing notes, photos, and
video — and ends up with a synchronized spatial + conversational record they
can review later. Setup happens on desktop, field capture happens on mobile,
and review happens on either.

## Core Value

The user can stand in a building, drop a pin on a floor plan exactly where they
are looking, and have audio + media + notes attached to that exact spot —
without breaking the live conversation and without needing perfect connectivity.

## Requirements

### Validated

<!-- Inferred from the existing Phase 1 monorepo. -->

- ✓ Supabase auth on web and mobile — existing
- ✓ Upload-first walkthrough creation from PDF or image — existing
- ✓ Walkthrough auto-naming from filename — existing
- ✓ Walkthrough detail page with editable name/address — existing
- ✓ Floor upload on detail page — existing
- ✓ Read-only viewer invite UI — existing
- ✓ Mobile cached walkthrough list with pull-to-refresh — existing
- ✓ Mobile local SQLite metadata storage — existing
- ✓ Mobile local filesystem walkthrough folder layout — existing
- ✓ Mobile master audio start/stop — existing
- ✓ Mobile node placement (currently at fixed `(50, 50)`, see Active) — existing
- ✓ Mobile typed notes — existing
- ✓ Mobile copy/paste note helpers — existing
- ✓ Mobile photo/video capture — existing
- ✓ Mobile local outbox sync (basic upsert) — existing
- ✓ Shared helper tests passing (audio, notes, naming, storage, sync) — existing

### Active

<!-- This milestone's scope. -->

#### Web viewer rebuild

- [ ] Replace the form-style walkthrough detail page with a full-screen viewer
- [ ] Continuous-scroll page-by-page rendering of the uploaded floor plan
- [ ] Native PDF rendering on the web (`react-pdf` or equivalent)
- [ ] Native rendering for image uploads (PNG, JPG/JPEG, HEIC)
- [ ] Floating side toolbar: select, place node, notes, pen, highlighter, photo, video
- [ ] Left rail showing each PDF page / image as a "floor" with click-to-jump
- [ ] Top bar with title, meta line, recording indicator, share, done
- [ ] Zoom controls (+/-/fit)
- [ ] Drop a pin at exact tap coordinates and save its position
- [ ] Drag a pin to reposition it; label and any open popup follow
- [ ] Click a pin to open a popup anchored next to it
- [ ] Popup quick-view with editable title, media, audio segment, notes
- [ ] Expand-to-sidebar button (`⤢`) on popup → roomier right-side panel
- [ ] Collapse-to-popup button (`⇲`) on sidebar
- [ ] Single-popup behavior by default; shift+click for multi-popup
- [ ] Click on empty canvas closes all popups
- [ ] Notes drawer (global) triggered by the notes tool

#### Format support

- [ ] Accept PDF (single or multi-page) on upload
- [ ] Accept PNG, JPG/JPEG, HEIC on upload
- [ ] Multi-page PDFs map to multi-floor walkthroughs (one page = one floor)
- [ ] Originals preserved in storage as source of truth

#### Mobile canvas + capture upgrades

- [ ] Render the active floor asset (native PDF or image) on the mobile canvas
- [ ] Tap-to-place nodes at actual page coordinates (replaces fixed `(50,50)`)
- [ ] Drag nodes after placement
- [ ] Pan and zoom on mobile canvas
- [ ] Mobile pin/popup interaction parity with web

#### Concerns triage

- [ ] Validate the existing PDF preview fix in a real browser (visual confirm)
- [ ] Persist master audio recording metadata to remote `audio_recordings`
- [ ] Sync engine: version-aware upsert and conflict record creation
- [ ] Sync engine: file upload integration (photos / videos / audio)
- [ ] Background-audio behavior tested on a real iPhone or Android device
- [ ] RLS performance review for `walkthroughs_shared_select`
  and `walkthrough_shares_invitee_select`

### Out of Scope

- Stripe / billing / paywalls — explicit "do not implement" in original spec
- Transcription pipeline — Phase 2 work in original spec
- Action items extraction — Phase 2 work in original spec
- Movement tracking (accelerometer / gyroscope / compass) — Phase 3 in spec
- Playback timeline (synced audio + nodes + transcript scrubbing) — Phase 3
- Templates with custom node types and icons — Phase 4
- Smart linking and other AI enhancements — Phase 4
- SVG floor plan input — defer until a real user asks
- Dedicated PDF rasterization pipeline — superseded by native-PDF decision
- Public sign-up / multi-tenant polish — internal use only this milestone

## Context

- Brownfield: Phase 1 of the original spec is already implemented as a TypeScript
  monorepo (`apps/web`, `apps/mobile`, `packages/shared`, `supabase/`). The
  current walkthrough detail page is form-style with a basic PDF iframe; this
  milestone replaces it with a real viewer.
- The user is non-technical and prefers short, plain-English explanations.
- Mockups for the new UX exist at `docs/mockups/home-screen.html`,
  `docs/mockups/walkthrough-screen.html`, and
  `docs/mockups/node-panel-comparison.html`. They proved the popup-with-expand
  pattern, multi-popup via shift+click, drag-to-move pins, and click-empty
  to close.
- Codebase map already produced at `.planning/codebase/` (STACK, ARCHITECTURE,
  STRUCTURE, CONVENTIONS, TESTING, INTEGRATIONS, CONCERNS).
- Concerns inventory at `.planning/codebase/CONCERNS.md` lists prior work's
  high/medium/low debt; the high and most medium items are folded into Active.
- AGENTS.md instructs all agents to read Next.js docs in
  `node_modules/next/dist/docs/` before writing Next code, because this repo
  is on Next 16.2.4 with `proxy.ts` (not the older `middleware.ts`).
- Three quick-win fixes were already applied this session: middle-dot
  separators verified UTF-8-clean in `apps/web/src/app/walkthroughs/[id]/page.tsx`,
  signed-URL TTL bumped to 24 hours in `apps/web/src/lib/walkthroughs.ts`, and
  a root `verify` script added to dodge the `next build` / `tsc` race.

## Constraints

- **Tech stack**: Next 16.2.4 + React 19 + Supabase on web; Expo 55 +
  React Native 0.85 + SQLite + tus-js-client on mobile;
  TypeScript everywhere; Vitest for shared package tests.
- **Tech stack**: PDF rendering — `react-pdf` on web,
  `react-native-pdf` on mobile (decided this milestone).
- **Audience**: internal / personal use this milestone — polish targets
  "I can demo this to one person without it being embarrassing", not
  "ready for paying customers".
- **Timeline**: target a working end-to-end demo within ~2-4 weeks.
- **Backend**: Supabase only (Postgres + Storage + Auth). No Stripe.
- **Mobile**: must remain offline-first; field capture works without
  connectivity and syncs later.
- **Originals**: original PDFs / images / audio are the source of truth
  and must be preserved in storage.
- **Deps**: no new heavyweight dependencies without a clear reason
  (the user is non-technical; complexity has a cost).

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Upload-first home page (no required name / address) | Original Phase 1 forced a name and "first floor" field at upload time; user found it confusing and Acrobat-like flow is the mental model | ✓ Good |
| Walkthrough name auto-derived from filename | Removes friction; user can rename anytime | ✓ Good |
| Native PDF rendering on both web and mobile | Sharper at any zoom, no rasterization pipeline to maintain; user pushed back on rasterize-only | — Pending |
| Single-popup-by-default, shift-click for multi | Avoids screen clutter from accidentally opening lots of pins | — Pending |
| Popup ⤢ expands into right sidebar; sidebar ⇲ collapses back | Popup is the fast in-context view; sidebar is the roomy work view | — Pending |
| Click-empty-canvas closes all popups | Matches user expectations from PDF / map apps | — Pending |
| Drag pins to reposition; label and open popup follow | Field reality: pin-once-then-locked is too rigid | — Pending |
| Web viewer first, then mobile parity, then concerns | Web viewer is the one screen the user actually sees | — Pending |
| Defer transcription, action items, playback, movement, templates | Phase 2-4 scope in original spec; not in this milestone | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-04-25 after initialization*
