# Feature Research

**Domain:** Mobile-first walkthrough capture (PDF/image floor plan viewer + spatial pins + continuous audio)
**Researched:** 2026-04-25
**Confidence:** HIGH for table-stakes (multiple competitors converge); MEDIUM for differentiators (subjective product calls); HIGH for anti-features (explicitly out of scope per `PROJECT.md`)

**Milestone-scoped:** This research is filtered to the active milestone — web viewer rebuild, mobile canvas + tap-to-place, format support (PDF/PNG/JPG/HEIC, native PDF on both), and concerns triage. Features that fall outside that scope are listed as "Differentiators (defer)" or moved to "Anti-Features (this milestone)" with the reason. Do not over-read this list — when in doubt, side with the milestone scope and the project's "internal/personal-use polish bar" constraint.

**Competitors surveyed:** OpenSpace (360 reality capture + auto-pinning), Fieldwire by Hilti (task pins on plans), Bluebeam Revu (PDF markup + punch list), Procore (site walks + observations), CompanyCam (photo doc, no plan pins), Drawboard PDF (annotation tools), Magicplan (mobile floor capture), Punchlist (pin-on-image feedback), PlanGrid / Autodesk Build (plan markup + sync).

---

## Feature Landscape

### Table Stakes (Users Expect These)

These are non-negotiable for a viewer/capture app to feel "real". Most are already in the milestone's Active list — calling them out here so the requirements doc treats them as MUST, not NICE.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Continuous-scroll multi-page PDF rendering | Default behavior in Acrobat, Bluebeam, OpenSpace, Fieldwire, every browser PDF viewer; "Acrobat mental model" is named in `App Description.txt` | M | Already in Active. Use `react-pdf` with virtualization (only render visible page ± 1-2 buffer per pdf.js guidance — rendering >25 pages at once tanks performance) |
| Native PDF render on web AND mobile (no rasterization) | iframe-style rasterized PDFs are blurry on zoom; competitor parity (Bluebeam, PlanGrid, Fieldwire all native) | M | Already a Key Decision. `react-pdf` (web) + `react-native-pdf` (mobile) per stack constraint |
| Image upload support: PNG, JPG/JPEG, HEIC | iPhone defaults to HEIC; rejecting HEIC = unusable on iOS | S–M | Already in Active. HEIC needs decode on web (heic2any or server-side); mobile is native. Validate that Supabase storage roundtrip preserves original |
| Zoom in / zoom out / fit-to-page | Universal in every PDF viewer ever shipped | S | Already in Active (+/-/fit). Add fit-to-width as a differentiator below |
| Pan (drag canvas when not in pin tool) | Same — universal | S | Already implied by "select / pan" tool |
| Pinch-zoom + two-finger pan on mobile | Native gesture expectation on iOS/Android | M | Mobile-only. Test against `react-native-pdf` gesture handling; may conflict with tap-to-place |
| Drop a pin at exact tap/click coordinates | Core product promise. Not having this = there is no product | S–M | Already in Active. Replace fixed `(50,50)`. Coordinates stored as page-relative (0–1 normalized) so they survive re-renders at different zoom |
| Drag to reposition existing pin | Field reality: people misplace pins. Already a Key Decision ("pin-once-then-locked is too rigid") | M | Already in Active. Label and any open popup must follow during drag (called out in `App Description.txt`) |
| Click pin → popup with content | Universal interaction (Fieldwire task pin, Punchlist comment pin, Procore observation pin) | M | Already in Active. Connector arrow / line to source pin is industry convention |
| Click empty canvas → close all popups | Matches PDF/map mental model. Already a Key Decision | S | Already in Active |
| Single-popup default + shift-click multi | Already a Key Decision (avoid screen clutter). Differs from competitors who default to single-only — that's fine | S | Already in Active |
| Per-pin: title, photos, video, audio segment, notes | Every comparable product (Fieldwire task, Procore observation, OpenSpace field note, Punchlist item) shows these same content slots | M | Already implied by Active. Audio segment = `{startMs, endMs}` reference into master audio (per original spec) |
| Floor / page rail with thumbnails + click-to-jump | Bluebeam, Fieldwire ("Thumbnail mode"), Adobe, every PDF reader. Multi-page PDF → multi-floor in this product, so this rail IS the floor switcher | M | Already in Active (left rail with page thumbnails + node count). One UI serves both "PDF page nav" and "floor switcher" |
| Recording indicator (red dot + elapsed time) when audio is rolling | Universal. Without it, user doesn't know if they're recording → loses entire walkthrough | S | Already in Active (top bar) |
| Auto-save (no save button) + "saved Xm ago" indicator | Modern web app expectation (Notion, Figma, Google Docs). Save buttons in 2026 feel broken | S | Already in `App Description.txt` meta line ("saved 2 min ago"). Drives the "no manual save" UX |
| Offline capture on mobile, sync on reconnect | Already an explicit constraint. Fieldwire and OpenSpace both offline-first; non-negotiable for site work | L | Already in Validated (basic) and Active (sync engine hardening). Concern: file upload integration listed in Active |
| Sync status indicator on each walkthrough card | Already designed in the home page (Synced / Draft pill per `App Description.txt`) | S | Already in Validated for the home page |
| Read-only share invitation | Already in Validated (`walkthrough_shares` table + invitee select RLS in Active concerns). Procore, Bluebeam Studio, PlanGrid all do this | M | Already exists; concern is RLS perf, not feature presence |
| Originals preserved in storage | Already a constraint. PDFs/images/audio are source of truth; viewer must not mutate them | S | Already in Active. Annotations stored separately, not flattened into the PDF (Bluebeam-style) |
| Mobile pin/popup interaction parity with web | Users will expect the same model on phone as desktop | M | Already in Active. The popup-with-expand pattern from mockups must port |

### Differentiators (Competitive Advantage — but defer past this milestone unless cheap)

These are where the product can shine, but **most are explicitly out of scope** for this milestone. Listed so the requirements doc can flag them and the roadmap can reference them later.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Continuous master audio + per-pin audio-segment references | THE differentiator vs all competitors. OpenSpace records 360 video, Fieldwire/Bluebeam/Procore record nothing — none of them keep a continuous voice track of the whole site visit synced to pin drops | L | Audio capture exists; concern in Active is **persisting audio_recordings metadata to remote** + sync. That's the gap |
| Fit-to-width zoom preset | Bluebeam, Adobe, OpenSpace all offer it alongside fit-to-page. Big plans usually want fit-width on a tall portrait monitor | S | Cheap to add to existing zoom controls. Recommend adding for the milestone; trivial cost, real win |
| Page rotation (90° increments) | Architectural plans are sometimes scanned upside down. Bluebeam/Adobe both have it | S | Cheap if `react-pdf` exposes it; otherwise defer. Per-page state, not global |
| Hover preview on pins (web only) | Reduces clicks when scanning a dense floor. Fieldwire shows task title on hover | S | Tiny tooltip with pin title + media count. Recommend for the milestone — small effort, real polish |
| Pin clustering at low zoom | Once a single floor has 30+ pins, UI gets unreadable. Standard pattern in mapping apps (Google Maps, Mapbox) and Procore. Drawn from "dense node clusters" in original spec edge cases | M | DEFER. User has not hit this scale yet (internal use). Flag for v2 |
| Categorized pin types (camera / door / WAP / outlet) with custom icons + color | Original spec called out "Templates" with node types; Fieldwire ships this; OpenSpace allows custom icons | M | Already in Out of Scope ("Templates" — Phase 4). Defer |
| Color-coded pin status (open / in-progress / done) | Fieldwire's signature feature ("color updates as task moves through verification") | S | DEFER. Requires a status model the product doesn't have yet |
| Search across pin titles / notes / media filenames | Bluebeam search is a standout feature; users expect Cmd+F in any document | M | DEFER unless trivial. With small N this milestone (internal use), browser Cmd+F over rendered DOM may suffice as MVP |
| Filter / sort pins (sidebar list view) | Fieldwire's right sidebar lists tasks with filter-by-category/status/assignee. Useful for "show me all photos" or "show me unfinished" | M | DEFER. Add when pin count justifies it |
| Pen + highlighter freehand annotation on canvas | Already in Active toolbar (Pen, Highlighter). Drawboard PDF and Bluebeam are best-in-class here. Pressure-sensitive ink is the bar on iPad/Surface | M | Already in Active toolbar but deprioritize implementation — draw later than pin work. Stylus-grade pressure handling is HIGH complexity, defer |
| Eraser / shapes (rectangle, cloud) | Original spec lists these. Bluebeam standard markup set | M | DEFER. Pen + highlighter is enough this milestone |
| Undo/redo on canvas actions | Figma-grade UX expectation. Original spec edge case ("misplace pin", "wrong floor") | M | RECOMMEND for milestone scoped to: undo last pin placed, undo last pin drag, undo last pin delete. Local stack only, no cross-session. Not full multi-action history |
| Public share link with expiry / password / watermark | Bluebeam Studio Sessions, Punchlist, ShareFile all do this. Procore allows revocation | M | DEFER. Current sharing model is invitee-only via Supabase auth, which is the right call for "internal use" |
| Access logs ("who viewed when") on shared walkthroughs | Useful for paid plans; overkill for internal | S–M | DEFER. Future. Out of scope per "internal/personal use" |
| GPS tag on captured photos | CompanyCam, PHOTO iD, Fulcrum all auto-GPS-stamp. Useful when reviewing what was captured outside | S | DEFER but cheap. iOS/Android already capture EXIF GPS — preserving it through upload is mostly free. Worth a 1-line acceptance criterion: "uploaded photos retain EXIF where the OS provides it." Not displayed anywhere yet |
| Compass orientation tagging on photo capture | OpenSpace, PHOTO iD use compass to orient. Useful for "which direction is this photo looking?" | M | DEFER (Phase 3 in original spec) |
| Voice-to-text node naming during capture | Hands-free site work. HammerTech, Fulcrum offer it | M | DEFER. Out of scope — closely tied to transcription which is Phase 2 |
| Voice commands ("drop pin here") | Hands-free dream. No competitor ships it well today | L | DEFER. Speculative |
| Auto-pin location via 360 walk path | OpenSpace's signature feature (pins are auto-placed by the 360 capture system) | XL | DEFER permanently for this product — different category |
| 3D fly-through / multi-floor projection ("same spot on different floors") | OpenSpace, Polycam, Cedreo offer this. For a site visitor's mental model it's useful but expensive | XL | DEFER. Out of scope. Not in original spec |
| Zoom-out minimap / loupe in corner | Bluebeam has it. Useful on huge floor plans | M | DEFER. Left thumbnail rail covers most of the value |
| ETA on sync ("uploading 3/12 — 45s remaining") | Polish; reduces "is this stuck?" anxiety. Standard in cloud sync apps | S–M | RECOMMEND lite version: a per-walkthrough sync progress banner that shows "Uploading… 3 of 12" — no time estimate, just a count. ETA estimation is fragile and not worth it this milestone |
| Offline indicator on web | If laptop loses wifi during review, user should know. Standard PWA pattern | S | DEFER. Web is review-side, mostly online. Cheap to add later |
| Per-pin "open with sidebar by default" preference | Personal flow tuning | S | DEFER. UX-quirk-of-one. Don't ship until requested |

### Anti-Features (Commonly Requested — DO NOT BUILD this milestone)

Things that look obvious but are actively wrong for the current milestone, the project's "internal use, demo-grade polish" target, or the explicit Out-of-Scope list in `PROJECT.md`.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| Manual save button | "I want to be in control of when changes save" | Modern UX is auto-save; manual save invites lost-data bugs and forces every screen to track dirty state | Auto-save + small "saved 2m ago" / "saving…" indicator (already designed) |
| Flatten annotations into the PDF | "I want to download THE marked-up PDF" | Destroys originals (a hard project constraint), prevents re-editing pins, and `react-pdf` doesn't write PDFs anyway | Annotations stored separately (already the design); export-to-flat-PDF is a future v2 feature with a bespoke renderer |
| Real-time collaborative editing (Figma/Bluebeam Studio style) | "Someone else might be reviewing the same walkthrough" | CRDT/OT is a multi-month project. The product is single-user-walking-a-site, not many-users-typing-at-once | Optimistic single-writer with sync conflict resolution (already in Active concerns: "version-aware upsert and conflict record creation"). Multi-viewer read-only is fine |
| Live cursor presence on shared walkthrough | "I want to see where my colleague is looking" | Adds presence channel + websocket plumbing for almost zero real-world value at this scale (internal use, async review) | Skip. Read-only share is enough |
| 3D model / BIM integration | Procore, Autodesk Build, OpenSpace all do this. "Why don't we?" | The product is "drop a pin on a flat plan." 3D BIM is a different product entirely. Adds Autodesk dependency, IFC parsers, viewer engine | Stay 2D. Multi-page PDF = multi-floor is enough |
| Auto-categorize pins via AI (vision models on photos) | "Make this smart" | Belongs to Phase 4 in original spec. Cost, latency, reliability, and a moving target. Easy to ship a worse experience than a manual tag | Templates (also deferred). User can rename a pin in 2s |
| Stripe / billing / paywalls / multi-tenant onboarding | "How will this make money?" | Explicitly out of scope in original spec and current milestone. Internal use only | Skip entirely. Add only after product-market fit |
| Public sign-up / company management / role-based permissions | "We'll need multi-tenant eventually" | Premature. Drags every backend query through tenant filtering. Invitee-only share is the current model | Stay invitee-only. Defer |
| Templates / custom node types / custom icons | "Construction users want camera vs door pins" | Phase 4 in original spec. Adds template editor UI, icon upload pipeline, per-walkthrough/global template scoping decisions, migration concerns | Default `Node N` naming with rename. User can write "Camera 1" in the title field. Ship the pin first |
| Movement tracking (accelerometer/gyro/compass-driven) | "Auto-place where I'm standing" | Phase 3 in original spec. Drift is real (acknowledged in original spec edge cases). Symmetrical buildings break it | Tap-to-place. The user knows where they are; trust them |
| Playback timeline (sync audio + transcript + pin highlights) | "Watching the walkthrough back" | Phase 3 in original spec. Requires transcription (Phase 2) to be useful | Defer. Audio segment per pin is a smaller, sufficient v1 |
| Transcription pipeline | "We need text for search" | Phase 2 in original spec. Adds STT vendor + cost + privacy story + correction UI | Defer. Audio playback alone is the v1 review experience |
| Action items extraction from transcript | Zoom-style "follow up to do" detection | Depends on transcription. Phase 2 work | Defer |
| SVG floor plan input | "What if someone has a vector floor plan?" | Explicit "defer until a real user asks" in PROJECT.md | Skip until requested. PDF/PNG/JPG/HEIC covers >99% of inputs |
| Dedicated rasterization service for PDFs | "Pre-render every page to PNG so the canvas is fast" | Native PDF (Key Decision) is sharper, smaller storage, no pipeline to maintain | Use `react-pdf` / `react-native-pdf` directly |
| Public link with shareable URL (no auth) | "I just want to send a link" | Out of scope. Internal use. Watermarking + expiry add complexity for zero milestone value | Use existing invitee-share with Supabase auth |
| Required-photo checklists on capture | Fieldwire / Procore inspections do this | Original spec doesn't include checklists; out of scope | Defer to a later "inspections" feature if requested |

---

## Feature Dependencies

```
Continuous-scroll PDF render (web)
   ├──requires──> Native PDF rendering (`react-pdf`)
   └──enables──> Tap-to-place pin at exact coords
                    ├──requires──> Page-relative coordinate model (0..1 normalized x,y + page index)
                    ├──enables──> Pin drag-to-reposition
                    │               └──enables──> Popup-follows-pin during drag
                    ├──enables──> Click-pin → popup
                    │               ├──enables──> Expand-popup-to-sidebar (⤢)
                    │               │              └──enables──> Collapse-sidebar-back (⇲)
                    │               ├──enables──> Shift-click multi-popup
                    │               └──enables──> Click-empty-canvas closes all
                    └──enables──> Per-pin content (media / audio-segment / notes)

Master audio capture (mobile)
   ├──validated── Already implemented (start/stop)
   ├──requires──> Persist audio_recordings to remote   <-- gap (Active concern)
   └──enables──> Per-pin audio-segment reference (timestamp range into master audio)
                    └──requires──> Pin objects to have a startMs/endMs field on the model

Multi-page PDF upload
   └──enables──> Multi-floor walkthrough
                    └──requires──> Left rail with per-page thumbnails + node count

Mobile tap-to-place pin
   ├──requires──> Mobile native PDF render (`react-native-pdf`)
   ├──requires──> Replace fixed (50,50) coord with real tap coords
   └──requires──> Pan/zoom on mobile canvas (otherwise can't aim taps on a big plan)

Sync engine (offline → online)
   ├──requires──> Version-aware upsert + conflict record (Active concern)
   ├──requires──> File upload integration for photos/videos/audio (Active concern)
   └──enables──> Sync status pill on home cards (already validated UI)

Read-only share (already validated)
   └──blocked-by──> RLS perf review on walkthroughs_shared_select (Active concern)

HEIC support
   ├──requires──> HEIC decode on web (mobile is native)
   └──enables──> Real-world iPhone uploads
```

### Dependency Notes

- **Pin coords MUST be page-relative (normalized 0..1) not pixel-absolute.** A floor plan rendered at zoom 1.0 has different pixel dimensions than at zoom 2.5; pins need to land at the same point on the document regardless. This decision is load-bearing for the entire pin model; pick it before writing the schema.
- **Master audio metadata persistence is the keystone for differentiator value.** The product's pitch (continuous audio + spatial pins) is empty until pin objects can reference an audio range that exists on the server. The Active concern "persist audio_recordings to remote" is therefore higher leverage than a feature add — it unlocks the differentiator.
- **The "left rail with thumbnails" is doing double duty** — it's the floor switcher AND the page navigator AND the implicit minimap. Build it once.
- **Drag-pin-with-popup-following is a non-trivial layout coordination problem** (popup is positioned relative to pin; pin moves under cursor; popup must reflow without jitter). Don't underestimate this; mockups proved the UX but the implementation needs care.
- **Multi-popup mode (shift-click) conflicts with the "single sidebar at a time" rule.** That conflict is already resolved in the design (only one popup expands to sidebar at a time; others stay popups). Make sure the requirements doc carries the rule across.
- **HEIC on web** depends on a browser-side decoder. Server-side decode (decode-on-upload to JPG, store both) is simpler than client-side and avoids per-viewer cost. Recommend server-side decode + serve JPG to web while preserving the HEIC original. Validate that this is acceptable to the "originals preserved" constraint (preserving the HEIC blob in storage = yes, that satisfies it).

---

## MVP Definition

### Launch With (this milestone — v1)

Mirrors `PROJECT.md` Active list, sharpened to "if any of these are missing, the milestone failed." Each one is a feature the user has already greenlit; the research above confirms they are the right cuts.

- [ ] Full-screen viewer shell replacing form-style detail page — **the screen the user actually sees**
- [ ] Continuous-scroll multi-page PDF render via `react-pdf` (web) — **the Acrobat mental model**
- [ ] Native single-page render for PNG, JPG/JPEG, HEIC uploads — **iPhone HEIC must work**
- [ ] Top bar: title, meta, recording indicator, share, done — **without the recording dot the user can't tell if audio is rolling**
- [ ] Left rail: per-page/floor thumbnail + node count + click-to-jump — **navigation + floor switcher in one**
- [ ] Floating side toolbar (select, place node, notes, photo, video; pen + highlighter UI present even if drawing logic is stubbed) — **the design lives or dies on this toolbar**
- [ ] Zoom: in / out / fit (recommend adding fit-width — cheap) — **standard PDF expectation**
- [ ] Tap/click to drop pin at exact page-relative coords — **replaces fixed (50,50)**
- [ ] Drag pin to reposition; label and open popup follow — **Key Decision; non-negotiable**
- [ ] Click pin → popup with editable title, media slot, audio-segment slot, notes slot — **even if the inner content slots show empty states, the shell must be there**
- [ ] Single-popup default + shift-click multi-popup — **Key Decision**
- [ ] Click empty canvas closes all popups — **Key Decision**
- [ ] Popup ⤢ expand-to-right-sidebar; sidebar ⇲ collapse-back-to-popup — **the differentiated interaction in the design**
- [ ] Global Notes drawer (typed only) triggered by Notes tool — **separate from per-pin notes**
- [ ] Auto-save with "saved Xm ago" meta line — **no manual save button**
- [ ] Mobile: native PDF render via `react-native-pdf` + tap-to-place + drag + pan/zoom + pin/popup parity with web — **mobile is the capture device; if this is broken, the product doesn't work**
- [ ] Mobile: persist master audio recording metadata to remote `audio_recordings` table — **unlocks the differentiator (Active concern)**
- [ ] Sync engine: version-aware upsert + conflict record + file upload integration for photos/videos/audio — **Active concern; without it, captures stay trapped on the phone**
- [ ] Validate PDF preview fix in real browser (visual confirm) — **Active concern; due diligence**
- [ ] RLS perf review for shared walkthrough selects — **Active concern; can quietly become a 5-second-load problem**
- [ ] Background-audio behavior tested on real iPhone + Android — **Active concern; iOS background audio has well-known footguns**

**Recommended additions (small effort, real polish):**
- [ ] Fit-to-width zoom preset (alongside +/-/fit-page)
- [ ] Hover-preview on pins (web only) — pin title + media count tooltip
- [ ] Undo (and redo if cheap) for: pin place, pin drag, pin delete — **scoped, in-memory, current session only**
- [ ] Sync progress banner: "Uploading 3 of 12" (no ETA) — **reduces "is it stuck?" anxiety**

### Add After Validation (v1.x)

Trigger to add: the user has demoed v1 and identifies the next pain.

- [ ] Pen + highlighter actually drawing (the toolbar buttons exist in v1; drawing storage and replay is the work) — **only if the user actually used those buttons in the demo**
- [ ] Pin clustering at low zoom — **trigger: a single floor reaches ~25 pins**
- [ ] Search across pin titles + notes — **trigger: user complains they can't find a specific pin**
- [ ] Filter/sort pin list view — **trigger: more than ~10 pins per floor regularly**
- [ ] Page rotation (90° increments) — **trigger: user uploads a sideways-scanned plan**
- [ ] Offline indicator on web — **trigger: user works on a flaky connection**
- [ ] EXIF GPS preserved on photo upload — **trigger: user asks "where was this photo taken?"**

### Future Consideration (v2+ — explicitly out of scope this milestone)

These are listed in PROJECT.md Out of Scope and align with original-spec phases. Listed here as a reference for the roadmap.

- [ ] Transcription pipeline (Phase 2 in original spec) — **defer until v1 demo proves audio is being captured well**
- [ ] Action items extraction from transcript (Phase 2)
- [ ] Movement tracking (accelerometer/gyro/compass) (Phase 3)
- [ ] Playback timeline (synced audio + nodes + transcript) (Phase 3)
- [ ] Templates with custom node types and icons (Phase 4)
- [ ] Smart linking / AI enhancements (Phase 4)
- [ ] Public share links with expiry / password / watermark / access logs (out of scope — internal use)
- [ ] 3D / BIM integration (out of scope — different product)
- [ ] Voice commands / hands-free capture
- [ ] Stripe / billing / multi-tenant onboarding (explicit do-not-build in original spec)
- [ ] SVG floor plan input (defer until requested)

---

## Feature Prioritization Matrix

P1 = Must have for the milestone. P2 = Recommended add this milestone (small effort, real polish). P3 = Defer to v1.x or later.

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Continuous-scroll PDF render (web) | HIGH | MEDIUM | P1 |
| Native PDF render on mobile | HIGH | MEDIUM | P1 |
| HEIC upload support | HIGH | MEDIUM | P1 |
| PNG/JPG upload support | HIGH | LOW | P1 |
| Top bar (title + meta + recording dot + share + done) | HIGH | LOW | P1 |
| Left thumbnail rail (page nav + floor switcher) | HIGH | MEDIUM | P1 |
| Floating side toolbar shell | HIGH | LOW | P1 |
| Zoom +/- / fit-page | HIGH | LOW | P1 |
| Tap-to-place pin at real coords | HIGH | MEDIUM | P1 |
| Drag pin (label + popup follow) | HIGH | MEDIUM | P1 |
| Pin popup quick-view | HIGH | MEDIUM | P1 |
| Single-popup + shift-click multi | HIGH | LOW | P1 |
| Click-empty closes popups | MEDIUM | LOW | P1 |
| Popup ⤢ → right sidebar (and ⇲ back) | HIGH | MEDIUM | P1 |
| Global Notes drawer (typed) | MEDIUM | LOW | P1 |
| Auto-save + "saved Xm ago" indicator | HIGH | LOW | P1 |
| Mobile pan/zoom canvas | HIGH | MEDIUM | P1 |
| Mobile pin/popup parity | HIGH | MEDIUM | P1 |
| Persist master audio metadata to remote | HIGH | MEDIUM | P1 |
| Sync engine: version-aware upsert + conflict record | HIGH | HIGH | P1 |
| Sync engine: file upload integration | HIGH | HIGH | P1 |
| RLS perf review on shared selects | MEDIUM | LOW | P1 |
| Background-audio test on real device | HIGH | LOW | P1 |
| Validate PDF preview fix in real browser | MEDIUM | LOW | P1 |
| Fit-to-width zoom preset | MEDIUM | LOW | P2 |
| Hover-preview on pin (web) | MEDIUM | LOW | P2 |
| Undo/redo (pin place/drag/delete only, in-memory) | MEDIUM | MEDIUM | P2 |
| Sync progress banner ("3 of 12") no ETA | MEDIUM | LOW | P2 |
| Page rotation (90°) | LOW | LOW–MEDIUM | P3 |
| Pin clustering | MEDIUM | MEDIUM | P3 |
| Search pins | MEDIUM | MEDIUM | P3 |
| Filter/sort pin list | MEDIUM | MEDIUM | P3 |
| EXIF GPS preserved on photo | LOW | LOW | P3 |
| Pen / highlighter drawing logic (not just toolbar) | MEDIUM | MEDIUM | P3 |
| Eraser / shapes (rect, cloud) | LOW | MEDIUM | P3 |
| Compass tagging | LOW | MEDIUM | P3 |
| Voice-to-text capture | LOW | HIGH | P3 |
| Templates / custom node types | LOW–MEDIUM | HIGH | P3 (out of scope) |
| Color-coded pin status | LOW | LOW | P3 |
| Public share link with expiry/watermark/logs | LOW | HIGH | P3 (out of scope) |
| Real-time collaborative editing | LOW | HIGH | P3 (anti-feature) |
| 3D fly-through / multi-floor projection | LOW | HIGH | P3 (anti-feature) |
| Transcription | HIGH (later) | HIGH | P3 (Phase 2) |
| Playback timeline | HIGH (later) | HIGH | P3 (Phase 3) |

---

## Competitor Feature Analysis

Quick scan of how each competitor handles the problems this milestone is solving. Useful for "why is our approach different?" justifications in design docs.

| Feature | OpenSpace | Fieldwire | Bluebeam Revu | Procore | CompanyCam | Drawboard PDF | Magicplan | Punchlist | This Product |
|---|---|---|---|---|---|---|---|---|---|
| Floor plan upload | 360 captures auto-pin | PDF/image upload + thumbnail tab | PDF, native viewer | Drawings tab w/ markup | No (photo-only) | PDF / image | App-built plans | PDF, image, Figma | PDF, PNG, JPG, HEIC |
| Pin placement | Auto by 360 walk + manual | Tap on plan, color by status | Punch markup symbols, drag-place | Pin/cloud linked to RFI/observation | N/A | Free-form annotation | Photos pin to room/object | Tap on file to comment | Tap-to-place at real coords |
| Pin content | 360 image, Field Note | Title, photos, status, due date, assignee | Markup props + Markups List entry | Linked records (RFI, photo, observation) | N/A | Annotation only | Photo, note | Threaded comments, assignee | Title, photos, video, audio segment, notes |
| Pin drag-to-move | N/A (auto-placed) | Yes | Yes | Yes | N/A | Yes | Limited | Yes | Yes (label + popup follow — Key Decision) |
| Multi-popup | One viewer | Right side panel (one task) | Markups list | Side panel (one item) | N/A | Floating one panel | One detail | One thread | Single by default, **shift-click for multi** (differentiator) |
| Popup→sidebar expand | N/A | Right panel only | N/A | Side panel only | N/A | N/A | N/A | N/A | **⤢ expand / ⇲ collapse** (differentiator) |
| Continuous audio | No | No | No | No | No | No | No | No | **Yes** (THE differentiator) |
| Per-pin audio range | No | No | No | No | No | No | No | No | **Yes** (audio segment ref into master) |
| Multi-page PDF as floors | No (uses 360 capture) | Yes | Yes (manual) | Yes | N/A | Yes | N/A | Yes | **Yes** (one page = one floor — Key Decision) |
| Continuous scroll page nav | N/A | Plan-by-plan | Yes (Acrobat-style) | Plan-by-plan | N/A | Yes | N/A | Per-file | **Yes** (Acrobat mental model — Key Decision) |
| Page thumbnails rail | N/A | Yes (Plans tab) | Yes (left panel) | Drawings list | N/A | Yes | N/A | Yes | **Yes** (left rail) |
| Zoom: in/out | Yes | Yes | Yes | Yes | N/A | Yes | Yes | Yes | Yes |
| Zoom: fit-width | Yes | Yes | Yes | Yes | N/A | Yes | N/A | Yes | Recommended add (P2) |
| Zoom: fit-page | Yes | Yes | Yes | Yes | N/A | Yes | N/A | Yes | Yes |
| Page rotation | N/A | Yes | Yes | Yes | N/A | Yes | N/A | N/A | Defer (P3) |
| Pin clustering at low zoom | Yes (by capture) | Yes | No (markups list) | Yes | N/A | No | N/A | No | Defer (P3) |
| Search across pins/text | Yes | Yes (filter) | **Yes (visual + text search — best in class)** | Yes | Yes | Yes (text) | Limited | Yes | Defer (P3) |
| Categorized pin types / icons | Limited | **Yes (categories: AV, Electrical, Fire, Geom, Security)** | Yes (Tool Chest custom symbols) | Yes (observation type) | N/A | N/A | Object library | Tags | Defer to Templates (Phase 4) |
| Color-coded pin status | N/A | **Yes (open/in-progress/verified)** | Yes (status field) | Yes | N/A | N/A | N/A | Yes (open/closed) | Defer (P3) |
| Hover preview on pin | Yes | Yes | Yes | Yes | N/A | Limited | N/A | Yes | Recommended add (P2) |
| Auto-save | Yes | Yes | Manual save (legacy) | Yes | Yes | Yes | Yes | Yes | Yes (planned) |
| Sync indicator | Yes | Yes | N/A (Studio sessions) | Yes | Yes | N/A | Yes | Yes | Yes (planned) |
| Offline mode | Limited | **Yes (offline plans + tasks)** | No (desktop) | Limited | Yes | Limited | Yes | No | **Yes** (mobile-first constraint) |
| Read-only share | Yes | Yes | Studio Sessions | Yes | Yes | Yes | Yes | Yes (public/invite) | Yes (invitee-only) |
| Public link w/ expiry | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Defer (out of scope — internal) |
| Watermark on share | Limited | Limited | Yes | Limited | No | Yes (paid) | No | No | Defer |
| Access logs on share | Yes (paid) | Yes | Yes | Yes | Yes | No | No | No | Defer |
| GPS-tag photos | Yes (Field Notes) | Yes | No | Yes | **Yes (signature)** | No | Yes | No | Defer EXIF passthrough (P3) |
| Compass orientation | Yes | No | No | No | No | No | No | No | Defer |
| Voice notes / voice-to-text | No | Limited | No | Limited | Limited | No | No | No | Defer (transcription is Phase 2) |
| 3D / multi-floor projection | Limited | Yes (3D models tab) | No | Yes (model viewer) | No | No | Yes | No | Out of scope (anti-feature) |

**Pattern that emerges:** Every competitor handles plan navigation, pinning, drag, and read-only share. The clear gap that defines this product is **continuous synced audio + per-pin audio segments**, plus a polished popup-with-expand-to-sidebar interaction the design team has already proven in mockups. Don't try to out-Fieldwire Fieldwire on task management or out-OpenSpace OpenSpace on 360 capture; lean into the audio differentiator.

---

## Sources

**Competitor product pages and help docs:**
- [OpenSpace Field Notes — automatic location pinning](https://www.openspace.ai/products/field/field-notes/)
- [OpenSpace 360 Capture — manual photo pinning](https://support.openspace.ai/en/articles/5063826-taking-a-capture-manual-360-photos)
- [OpenSpace mobile app](https://www.openspace.ai/products/mobile-app/)
- [Fieldwire — Plan View and Markup Tools (mobile)](https://help.fieldwire.com/hc/en-us/articles/360049713811-Introduction-to-the-Plan-View-and-Markup-Tools-Mobile)
- [Fieldwire — Single Plan View and Markup Tools (web)](https://help.fieldwire.com/hc/en-us/articles/202909260-How-to-use-the-Single-Plan-View-and-Markup-Tools-Web)
- [Fieldwire — Plans tab and thumbnail/list view](https://help.fieldwire.com/hc/en-us/articles/360061902452-How-to-use-the-Plans-Tab-and-Upload-Plans-to-Fieldwire-Projects-on-the-Web)
- [Fieldwire — Tasks introduction (color-coded pin status)](https://help.fieldwire.com/hc/en-us/articles/360003458332-Introduction-to-Tasks)
- [Fieldwire — Field task management blog](https://www.fieldwire.com/blog/field-task-management/)
- [Fieldwire — Punch List App](https://www.fieldwire.com/punch-list-app/)
- [Bluebeam Revu — punch list and Markups List tooling](https://www.tavco.net/articles/create-a-punch-list-for-construction-using-bluebeam-revu)
- [Bluebeam Revu — markup tools and Tool Chest](https://university.bluebeam.com/working-with-markup-tools)
- [Bluebeam Revu — efficient punch list management](https://novedge.com/blogs/design-news/bluebeam-tip-efficient-punch-list-management-in-bluebeam-revu-key-tools-and-techniques)
- [Bluebeam — Visual Search across PDFs](https://www.brightergraphics.com/guides/how-to-use-visual-search-in-bluebeam-revu-21)
- [Bluebeam — Search Panel reference](https://support.bluebeam.com/online-help/revu20/Content/RevuHelp/Menus/Window/Panels/Search/Search--MTV.htm)
- [Procore — Observations product overview](https://www.procore.com/quality-safety/observations)
- [Procore — Observations user guide](https://support.procore.com/products/online/user-guide/project-level/observations)
- [Procore — generate locations hierarchy from drawings](https://en-gb.support.procore.com/products/online/user-guide/project-level/admin/tutorials/generate-locations-from-drawings)
- [OpenSpace × Procore observation generation](https://support.openspace.ai/hc/en-us/articles/41944648935315-Generate-Procore-Observations-in-OpenSpace)
- [Drawboard PDF — product tour (markup tools)](https://www.drawboard.com/pdf/product-tour)
- [Drawboard PDF — iOS / Mac markup tools reference](https://support.drawboard.com/hc/en-us/articles/13324412767247-Drawboard-PDF-Using-Markup-tools-on-iOS-Mac)
- [CompanyCam features (photo doc, GPS, no plan pins)](https://companycam.com/features)
- [CompanyCam review (no floor plan pinning)](https://softabase.com/software/construction/companycam)
- [Magicplan — top features overview](https://help.magicplan.app/about-magicplan)
- [Magicplan — photos and notes per floor/room/object](https://help.magicplan.app/add-information-and-photos-on-floor-level)
- [Punchlist — pin comments on plans/images/PDF](https://punchlist.com/)
- [PlanGrid (Autodesk Build) — markup and mobile sync](https://construction.autodesk.com/products/plangrid/)

**Technical / UX references:**
- [react-pdf — performance and virtualization for large PDFs](https://github.com/wojtekmaj/react-pdf/discussions/1691)
- [react-pdf-viewer — Scroll Mode plugin](https://react-pdf-viewer.dev/plugins/scroll-mode/)
- [react-pdf-viewer — Zoom plugin (fit-width, fit-page)](https://react-pdf-viewer.dev/plugins/zoom/)
- [Pin clustering for large pin counts](https://devblogs.microsoft.com/dotnet/pin-clustering-in-dotnet-maui-maps/)
- [Auto-save and offline indicator UX patterns](https://chrisworth.dev/posts/power-apps-offline-capabilities-guide/)
- [Konva — undo/redo on canvas with React](https://konvajs.org/docs/react/Undo-Redo.html)
- [Dynamic watermarking for shared documents](https://www.peony.ink/blog/dynamic-watermarking-guide)
- [Adobe — adjusting PDF views (continuous scroll baseline)](https://helpx.adobe.com/acrobat/using/adjusting-pdf-views.html)

**Internal sources read for context:**
- `C:\Users\icalvo\Documents\Codex\Walkthrough\.planning\PROJECT.md`
- `C:\Users\icalvo\Documents\Codex\Walkthrough\App Description.txt`

---
*Feature research for: Mobile-first walkthrough capture (PDF/image floor plan viewer + spatial pins + continuous audio)*
*Researched: 2026-04-25*
