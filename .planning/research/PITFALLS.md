# Pitfalls Research

**Domain:** Mobile-first walkthrough capture (Next 16 + react-pdf web, Expo 55 + react-native-pdf mobile, Supabase, long-running master audio, offline-first sync, pins on PDF coordinates)
**Researched:** 2026-04-25
**Confidence:** HIGH on PDF rendering, audio, RLS, tus, hydration (Context7 + GitHub issues + Supabase docs verified). MEDIUM on coordinate-system bugs (synthesised from PDF.js coordinate semantics + this codebase's percentage-coordinate model). MEDIUM on UX pitfalls (drawn from mockup decisions + general patterns).

## Critical Pitfalls

### Pitfall 1: react-pdf SSR explodes the App Router page

**What goes wrong:**
A Server Component imports `react-pdf` (or a child Client Component imports it without `ssr: false`), Next 16 tries to render it during SSR/RSC, and it crashes with `DOMMatrix is not defined`, `Promise.withResolvers is not a function`, or `pdfjs.GlobalWorkerOptions is undefined`. The page either fails to build, fails to render, or shows a broken hydration error in the browser. This is the single most common react-pdf integration failure.

**Why it happens:**
`react-pdf` depends on `pdfjs-dist`, which expects a browser environment (`window`, `DOMMatrix`, `OffscreenCanvas`). Next.js by default tries to render every page on the server. The `pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()` recipe must run in the **same module** that uses `<Document>`/`<Page>` because module load order can clobber the worker setting. AGENTS.md already calls this out: this is "not the Next.js you know" — Next 16 + React 19 RSC defaults amplify the failure modes.

**How to avoid:**
1. Put all PDF rendering in a single Client Component file (`'use client'` at the top).
2. Import the PDF component into the page via `next/dynamic` with `{ ssr: false }`. Do not just mark the parent as `'use client'` — that still RSC-prerenders by default in Next 16.
3. In that Client Component, set `pdfjs.GlobalWorkerOptions.workerSrc` at module top using `new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()` — same file as `<Document>`.
4. Do **not** rely on copying the worker to `/public` and hardcoding a path; the bundler-resolved URL is the supported recipe in current react-pdf.
5. Add `react-pdf/dist/Page/AnnotationLayer.css` and `react-pdf/dist/Page/TextLayer.css` imports to the same Client Component or globals.
6. If using pnpm: add `public-hoist-pattern[]=pdfjs-dist` to `.npmrc` (this repo is npm, so not currently relevant — flag if we ever switch).

**Warning signs:**
- "ReferenceError: DOMMatrix is not defined" in dev console or build log.
- "Cannot read properties of undefined (reading 'workerSrc')" runtime error.
- The page renders fine on hard reload but flashes blank or errors during client-side navigation.
- `npm run build` works but the page 500s in production.

**Phase to address:**
Phase: Web viewer shell + native PDF rendering (the first phase that touches `react-pdf`). A boundary check during PR review: every file importing from `react-pdf` must start with `'use client'`, and the page that hosts it must use `next/dynamic({ ssr: false })`. Add this to phase Acceptance Criteria.

---

### Pitfall 2: react-native-pdf gesture conflicts with parent ScrollView swallow pinch-to-zoom

**What goes wrong:**
The mobile capture screen wraps the PDF in a `ScrollView` (or has the canvas inside one), and pinch-to-zoom either does nothing, jitters between zoom and scroll, or zooms the outer scroll instead of the page. Tap-to-place-pin starts firing during attempted pans because the gesture handler can't disambiguate.

**Why it happens:**
`react-native-pdf` has its own internal scroll/zoom handling on iOS (`scrollEnabled`, `scale`, `minScale`, `maxScale`). When wrapped in a parent `ScrollView`, both compete for the same touch stream. RN Gesture Handler's `Gesture.Pinch()` and the legacy `PinchGestureHandler` (deprecated, will be removed) need explicit `simultaneousHandlers` / `Gesture.Race()` / `Gesture.Exclusive()` composition to coexist. Issue #2332 and #2616 in `software-mansion/react-native-gesture-handler` document this exact "horizontal ScrollView steals horizontal pinches" failure.

**How to avoid:**
1. Do **not** put `react-native-pdf` inside a `ScrollView`. Let the PDF component own scrolling for vertical multi-page PDFs (it does this natively).
2. For tap-to-place pins, render an absolutely-positioned overlay `View` on top of the PDF and attach a single `Gesture.Tap()` to that overlay — not nested taps.
3. For pin drag-after-place, use `Gesture.Pan()` on the pin sprite with `Gesture.Race()` against the PDF's pinch — never `Gesture.Simultaneous()`, which causes drift.
4. Use the modern `Gesture.*` API from `react-native-gesture-handler` v2; the old `*GestureHandler` components are slated for removal.
5. If a parent scroll is unavoidable (e.g., a left rail of floor thumbnails next to the canvas), put the PDF inside its own root view, not a `<ScrollView contentContainerStyle>` wrapper.

**Warning signs:**
- Pinch zoom works on simulator but not on a real device (or vice-versa).
- Tap-to-place fires during a clearly intended pan.
- Console warnings about `PinchGestureHandler is deprecated`.
- iOS pinch zooms the page itself; Android pinches do nothing.

**Phase to address:**
Phase: Mobile canvas rebuild (tap-to-place + pan/zoom). This phase MUST include real-device QA — the simulator does not faithfully reproduce gesture races. Add to Acceptance Criteria: "Given a multi-page PDF on a real iPhone, when I pinch with two fingers, then the page scales without scrolling the floor list."

---

### Pitfall 3: Coordinate drift between web and mobile because of mixed coordinate spaces

**What goes wrong:**
A pin placed at `(312, 480)` on the web canvas shows up shifted, off-page, or on the wrong page on mobile (or vice-versa). The error scales with zoom level and varies by device — "off by a pixel" on iPhone 13, "off by 30px" on iPad. Worse, it looks correct in dev (matching DPR) and broken in the field. Existing code already stores `x`/`y` as percentages (0–100) per the CONCERNS.md note, but the canvas is currently a placeholder, so the contract is not yet enforced anywhere.

**Why it happens:**
There are at least five coordinate spaces in play and they are easy to confuse:
1. **PDF user space** — origin bottom-left, units = points (1/72 inch), independent of zoom and DPR. This is the canonical space.
2. **PDF.js viewport** — origin top-left, units = CSS pixels at the chosen scale. Created via `page.getViewport({ scale, rotation })`.
3. **Canvas device space** — origin top-left, units = physical pixels (CSS pixels × `devicePixelRatio`).
4. **DOM event space** — origin = element top-left, units = CSS pixels, **affected by CSS `transform: scale()`**.
5. **Native iOS/Android view space** — origin top-left, units = "points" on iOS / "dp" on Android, both DPR-aware but with different semantics from PDF points.

Rotation flips the y-axis. `viewport` vs `viewBox` (SVG-style) confuse devs into using the wrong width/height for normalization. Subpixel rounding (johnresig.com sub-pixel article; Chromium subpixel scrollTop work) means a `translate(312.6px, 480.4px)` looks fine but a `left: 312.6px` may render at a different physical pixel than the canvas event reported.

**How to avoid:**
1. **Choose ONE canonical persisted coordinate**. Recommendation: percentage of page width/height in the PDF user space (after accounting for rotation), per page. Already what CONCERNS.md proposes. Stick to it everywhere — never persist pixels, never persist viewport coordinates.
2. Write **two pure conversion functions** in `packages/shared`:
   - `toCanonical(domEvent, pageRect, rotation): { pageIndex, xPct, yPct }`
   - `fromCanonical(canonical, pageRect, rotation): { left, top }` (CSS px relative to page surface)
   Test both with snapshot tests covering rotation 0/90/180/270.
3. Always read element rect with `getBoundingClientRect()` (web) / `measure()` (RN) at click time — never cache it across zoom changes.
4. On web, place the pin overlay as a child of the same scaled container as the `<Page>` so CSS transforms apply uniformly. Do not place pins in a sibling overlay that's transformed independently.
5. On native, use `react-native-pdf`'s `onPageSingleTap(page, x, y)` which returns coordinates in the page's own space — convert directly, do not re-derive from screen space.
6. Round percentages to 4 decimal places when persisting — enough precision (~0.0001% of an A4 page = ~0.03mm) without thrashing version diffs.
7. Forbid `devicePixelRatio` from appearing in any persistence path. It's a render-time concern only.

**Warning signs:**
- Pin placed at zoom 100% appears in a different spot at zoom 200%.
- Pin syncs from mobile to web and lands a few pixels off — and the offset is constant per device.
- Pin position changes when the user rotates a page in the viewer.
- A snapshot test that round-trips `toCanonical(fromCanonical(p)) === p` fails or has noticeable drift.

**Phase to address:**
Phase: Node placement (web). The conversion functions and snapshot tests must land before either platform persists tap coordinates. Mobile parity phase reuses the same shared helpers. Add to Phase Acceptance Criteria: "Given a pin placed on web at any zoom and rotation, when the same walkthrough loads on mobile, then the pin shows at the same point on the page within 0.5% of page width."

---

### Pitfall 4: iOS suspends the app and silently kills the master audio recording

**What goes wrong:**
User starts the walkthrough, recording shows the red dot for 45 minutes, user taps "Stop", and the resulting m4a is 12 seconds long — or the file is missing entirely. No error. The conversation is gone. This is the worst possible failure for a non-technical user trusting the product.

**Why it happens:**
iOS suspends apps aggressively. To survive backgrounding and screen lock, the app must (a) declare `UIBackgroundModes = ["audio"]` in `Info.plist`, (b) call `setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, allowsBackgroundRecording: true })` before recording, and (c) keep the `AVAudioSession` active. expo-audio supports all three but the existing code only sets the audio mode — Info.plist injection requires the `expo-audio` config plugin with `enableBackgroundRecording: true`, which the README in this repo flags as untested. Phone-call interruption is a separate failure: expo-audio (and expo-av before it) handles `AVAudioSessionInterruptionTypeBegan` but not consistently the `Ended` event (expo issue #31964), so recording does not resume after a call.

**How to avoid:**
1. Add the expo-audio config plugin to `app.json` with `enableBackgroundRecording: true` and `microphonePermission` text.
2. After running `npx expo prebuild`, verify `Info.plist` contains `UIBackgroundModes = ["audio"]` AND `NSMicrophoneUsageDescription`. Snapshot the plist and check it into git.
3. Wire interruption listeners explicitly: when `Began` fires, call `recorder.pause()`; when `Ended` fires (or when the app returns to foreground from a known interruption), explicitly call `recorder.record()` to resume. Do not assume expo-audio resumes automatically.
4. On every recorder state change, persist `{ session_id, started_at, last_heartbeat_at, state }` to local SQLite. On app launch, if `state === "recording"` and `last_heartbeat_at` is more than 30s old, surface a recovery prompt: "Your last recording may have been interrupted. Save what was captured?"
5. Test physically on a real iPhone with: (a) screen lock for 5 min, (b) background for 5 min, (c) incoming phone call answered then ended, (d) AirPods connect/disconnect mid-recording.
6. Show the elapsed time from a `Date.now() - startedAt` calculation, not from the recorder's reported elapsed — the recorder lies about elapsed time across interruptions. If the wall-clock and recorder disagree by more than 5s, surface a soft warning.

**Warning signs:**
- "It worked in Expo Go" — Expo Go disables some of the OS audio policies. Always test a custom dev client / production build.
- The recorder reports duration but the file size on disk doesn't match (~1MB/min for AAC).
- iPhone shows the red status bar pill (microphone-in-use) for a few seconds then it disappears mid-recording — that's iOS killing the session.
- User reports "I lost my recording" — almost always this pitfall, not a bug elsewhere.

**Phase to address:**
Phase: Concerns triage / background-audio validation. This must happen on a real device before declaring the milestone demo-ready. Acceptance Criteria: "Given a 30-min recording with screen lock and a simulated phone call, when the user taps Stop, then the m4a file duration matches the wall-clock duration within 10s and is saved locally."

---

### Pitfall 5: Android foreground service and Doze mode kill recording silently

**What goes wrong:**
Android equivalent of pitfall 4, but worse: Android Doze mode aggressively suspends apps after 15-30 minutes of screen-off, and on Android 14+ the OS now requires a typed foreground service (`microphone`) with the right runtime permission. Without it, recording stops without any user-visible error.

**Why it happens:**
- Android 14 (API 34) requires `<service android:foregroundServiceType="microphone">` in the manifest.
- `RECORD_AUDIO` is a "while-in-use" permission; you cannot start a microphone foreground service from the background (BOOT_COMPLETED, broadcast receiver, etc.).
- Doze mode defers wake locks and may freeze the app process. Even with a foreground service, OEM skins (Xiaomi, Samsung, Huawei) layer additional aggressive killers on top.
- Expo SDK 55's expo-audio has reworked Android FGS handling, but the config plugin still needs `enableBackgroundRecording: true` to inject the right manifest entries.

**How to avoid:**
1. Same expo-audio config plugin as iOS, with `enableBackgroundRecording: true`. Verify the prebuild produces a `<service>` entry with `foregroundServiceType="microphone"` in `AndroidManifest.xml`. Snapshot it.
2. Verify `RECORD_AUDIO` and `FOREGROUND_SERVICE_MICROPHONE` permissions are in the manifest.
3. Use the recording heartbeat strategy from pitfall 4 — do not rely on the OS to keep you alive; rely on detecting that you weren't.
4. On startup, check `BatteryOptimizations` exemption status; if not exempted, prompt the user once at first record. This is a documented Expo pattern but easy to forget.
5. Test on at least: stock Pixel (closest to AOSP), one Samsung device, one Xiaomi device (most aggressive killer). If we can't test all three, document which we tested.

**Warning signs:**
- Recording works for the first 5 minutes then truncates.
- "Recording audio" notification disappears mid-session.
- Logcat shows `ANR in service` or `forced stop`.
- Works on a Pixel emulator, fails on a real Samsung.

**Phase to address:**
Same phase as pitfall 4 (background-audio validation). Acceptance Criteria parallel: "Given a 30-min recording on a real Android device with screen off, when the user returns and taps Stop, then the m4a duration matches wall-clock within 10s."

---

### Pitfall 6: Last-write-wins sync silently overwrites field captures with old web edits

**What goes wrong:**
User captures notes on a node in the field for an hour. While syncing happens, they (or a co-editor) tweak the same node's title on the web. Because the existing `syncQueue.ts` uses bare `.upsert()` with no version check, the older write wins (whichever lands second), and the field notes vanish. The user sees their note disappear with no warning and no conflict UI. CONCERNS.md flags this as medium severity but its blast radius for offline-first is critical.

**Why it happens:**
`upsert(payload, { onConflict: "id" })` overwrites the row unconditionally. There is no version column comparison, no `updated_at` check, no conflict detection. The shared package has helpers for `sync_conflicts` records but they aren't wired into the sync path. Compounding: client clock skew means even a `WHERE updated_at < NEW.updated_at` predicate is unsafe — devices in different time zones, with stale clocks, or racing during sync can produce the same nominal timestamp. Pure last-write-wins is "simple and can lose data," explicitly called out in offline-first literature.

**How to avoid:**
1. Add a monotonic `version BIGINT` column to every entity that the client edits (`nodes`, `notes`, `audio_recordings`). Increment on every local write, never decrement, never reuse.
2. Sync upsert becomes: `UPDATE ... WHERE id = ? AND version < ?` (server-side enforced via a Postgres function or a careful RLS-friendly query). If 0 rows updated and the server's version is higher, write a `sync_conflicts` row instead.
3. Use a **Hybrid Logical Clock** (HLC) timestamp — wall time + logical counter — for the version, so causality survives clock skew and offline reconnects. Pure `Date.now()` is fragile here.
4. Server-side: install a Postgres trigger that bumps `version` if the client sends a stale value but the data differs. This is the safety net.
5. For files (photos/videos/audio), atomicity is different — see pitfall 8 (orphaned uploads).
6. Build a minimal conflict UI before launch — even a single "X notes were edited in two places, pick one" modal beats silent loss. CONCERNS.md punts this to Phase 2; reconsider if the milestone goal is "demo without embarrassment".

**Warning signs:**
- User reports "my note disappeared" without reproducible steps.
- `sync_conflicts` table is empty after a multi-device session that should have produced conflicts.
- Two devices both successfully sync a node within 10s of each other, with different content.

**Phase to address:**
Phase: Sync engine upgrade (version-aware upsert + conflict records). Acceptance Criteria: "Given a node edited on mobile while offline, when the same node is edited on web before mobile syncs, then both edits are preserved and a conflict record is created — neither is silently overwritten."

---

### Pitfall 7: Supabase RLS subquery policies degrade from milliseconds to seconds at scale

**What goes wrong:**
The existing `walkthroughs_shared_select` and `walkthrough_shares_invitee_select` policies use `EXISTS (SELECT 1 FROM walkthrough_shares ...)` subqueries that are flagged by Supabase advisor as `auth_rls_initplan` warnings. They work fine with 10 walkthroughs. At 1000 walkthroughs, the listing page slows to >1s. At 10k+ rows, queries time out. The user is internal-only this milestone, so this is latent — but it gets baked into every later phase if not fixed.

**Why it happens:**
RLS policies execute for every row scanned. `auth.uid()` and `auth.jwt() ->> 'email'` get evaluated per row. The `EXISTS` subquery against `walkthrough_shares` may not use an index efficiently because the subquery sees `walkthroughs.id` as a correlated column. Supabase docs explicitly recommend wrapping `auth.uid()` and similar functions in `(select ...)` so Postgres treats them as `initplan` (cached once per query) instead of per-row.

**How to avoid:**
1. Rewrite policies to wrap `auth.uid()` and `auth.jwt()` calls in `(select auth.uid())`:
   ```sql
   create policy walkthroughs_shared_select on public.walkthroughs
     for select to authenticated
     using (
       exists (
         select 1
         from public.walkthrough_shares shares
         where shares.walkthrough_id = walkthroughs.id
           and shares.revoked_at is null
           and (
             shares.invitee_user_id = (select auth.uid())
             or lower(shares.invitee_email::text) = lower((select auth.jwt() ->> 'email'))
           )
       )
     );
   ```
2. Add a composite index: `CREATE INDEX walkthrough_shares_invitee_idx ON walkthrough_shares (walkthrough_id, invitee_user_id) WHERE revoked_at IS NULL;` — and a parallel one on lowered email.
3. **Storage policies** must be reviewed in parallel — CONCERNS.md notes viewers can read row metadata but not storage objects. Mismatched scope = 403s on signed URL fetches even though the row is visible. Add a viewer storage policy that uses the same `(select auth.uid())` wrap pattern.
4. For the medium-term, denormalise: add a `shared_user_ids UUID[]` column on `walkthroughs` updated by trigger from `walkthrough_shares`. Policies become `auth.uid() = ANY(shared_user_ids)` — index-friendly.
5. Run Supabase advisor as part of CI on every migration PR.

**Warning signs:**
- Supabase advisor `auth_rls_initplan` warning on any policy.
- Walkthrough list page slows down as the table grows in dev.
- 403 on a signed URL when the row itself is fetchable (= storage policy / row policy mismatch).

**Phase to address:**
Phase: Concerns triage (RLS performance review). Already in-scope for this milestone. Acceptance Criteria: "Given 1000 walkthroughs in the database, when an authenticated user lists them, then the query plan for `walkthroughs_shared_select` shows InitPlan (one execution of auth.uid()) and total query time is under 100ms."

---

### Pitfall 8: tus-js-client + React Native — cross-session resume is not available

**What goes wrong:**
The team assumes "we picked tus, so resumable uploads survive app kill." A user uploads a 200MB video, the app gets killed by the OS (or user) at 80%, they reopen, and the upload starts from byte zero. On a slow site connection, it never finishes. Worse: every kill-restart cycle leaves an orphaned partial upload object in Supabase Storage, which counts against quota.

**Why it happens:**
`tus-js-client`'s cross-session resume relies on `tus.canStoreURLs` — backed by `localStorage` on web. **In React Native, `tus.canStoreURLs` is `false`** (verified in tus docs). The fingerprint URL storage that lets you call `findPreviousUploads()` is not available. Within a single session (app foregrounded, even backgrounded briefly), resume works. After app kill, it does not — unless you implement custom URL storage. Additionally, Supabase Storage requires a **hardcoded 6MB chunk size** (`6 * 1024 * 1024`); other values cause uploads to stall silently.

**How to avoid:**
1. Implement a custom `urlStorage` for tus that persists the upload URL and fingerprint in SQLite (already in the stack). On app launch, scan the outbox for in-flight uploads, call `findPreviousUploads()` against the custom storage, and resume.
2. Set `chunkSize: 6 * 1024 * 1024` for every Supabase Storage tus upload — non-negotiable.
3. Set `removeFingerprintOnSuccess: true` so successful uploads don't pile up storage entries.
4. Set `retryDelays: [0, 1000, 3000, 5000, 10000, 20000]` and an `onShouldRetry` that returns `false` for 401/403 (auth issues, no point retrying) but `true` for 5xx and network errors.
5. The resumable upload URL itself expires after 24 hours per Supabase docs — if a user kills the app, doesn't reopen for a day, the resume URL is dead. Detect 410 Gone responses and start fresh, garbage-collecting the orphaned upload.
6. For the orphan problem on the server side: Supabase Storage retains incomplete uploads. Schedule a weekly cleanup job (Supabase scheduled function) that deletes uploads with `creationTime > 7 days` that never completed.

**Warning signs:**
- User reports "my video uploaded for an hour and then started over."
- Storage usage grows faster than completed assets would explain (orphaned partials).
- Network tab shows 200/204 patches that don't accumulate progress (wrong chunk size).
- `findPreviousUploads()` returns `[]` after an app kill even though we know an upload was in-flight.

**Phase to address:**
Phase: Sync engine — file uploads. Acceptance Criteria: "Given a 50MB upload at 60% progress, when the app is force-killed and reopened, then the upload resumes from at least 50% (allowing one chunk of replay), and Supabase Storage contains exactly one final object after completion."

---

### Pitfall 9: Hydration mismatches from browser extensions on the viewer page

**What goes wrong:**
The new viewer page renders fine in your browser. A user opens it in Chrome with ColorZilla or Grammarly installed and gets a console flood of "Hydration failed because the initial UI does not match what was rendered on the server" — sometimes the page actually fails to interactive-hydrate, leaving pins unclickable. The user is non-technical and sees "broken app", not "extension issue".

**Why it happens:**
React 19 + Next 16 hydration is stricter. Browser extensions inject attributes (`cz-shortcut-listen="true"`, `data-grammarly-shadow-root`, etc.) into the DOM **between** the SSR HTML being delivered and React hydrating. React diffs the server HTML against the now-mutated DOM and bails. Vercel discussion #72035 documents this exact failure mode for ColorZilla. Compounding for this app: signed URL generation includes `Date.now()` or random tokens, which create their own SSR/CSR mismatches if computed during render.

**How to avoid:**
1. Add `suppressHydrationWarning` to `<html>` and `<body>` in the root layout to swallow attribute-injection mismatches without losing real ones.
2. **Never** call `Date.now()`, `Math.random()`, `crypto.randomUUID()`, or any non-deterministic function during SSR render of the viewer. Compute signed URLs server-side (in a Server Component or server action) and pass them as props.
3. Move signed URL refresh logic to a `useEffect` that runs only after mount — never as part of the server-rendered HTML.
4. Wrap any direct DOM manipulation in `useEffect`; never touch `window` or `document` during render.
5. The PDF canvas itself MUST be in a `next/dynamic({ ssr: false })` wrapper (see pitfall 1) — this also sidesteps PDF-related hydration issues.
6. Test the production build (`next start`) in at least Chrome with one common extension installed. Hydration errors only fire in production if `reactStrictMode` is on; verify the config.

**Warning signs:**
- Console error "Hydration failed" only appears on certain users' machines.
- The viewer renders briefly then "resets" (React unmounts the broken tree and re-renders client-only).
- `cz-*`, `data-grammarly-*`, `data-darkreader-*`, or similar attributes in the rendered DOM that aren't in source.
- Pins render but don't respond to clicks until a hard reload.

**Phase to address:**
Phase: Web viewer shell. Acceptance Criteria: "Given a Chrome browser with at least one DOM-injecting extension installed, when the viewer loads in production mode, then no hydration error appears in the console and pin clicks fire on first try."

---

### Pitfall 10: Pin popups scroll off-screen and lose work on accidental navigation

**What goes wrong:**
User clicks a pin near the bottom of a tall PDF page, the popup appears anchored next to the pin but the bottom half is below the fold. They scroll, the popup unmounts because it was anchored to a now-off-screen pin, and the half-typed title is gone. Or: the user types a long note in the popup, hits browser back, navigates away, and the unsaved text is silently lost.

**Why it happens:**
The mockups (per `App Description.txt`) put the popup adjacent to the pin with a connector arrow. Naive anchored positioning doesn't account for: viewport edges (popup extends below the fold), zoom level (popup grows but viewport doesn't), continuous-scroll between pages (popup attached to page A is invisible when scrolling past), or `beforeunload` semantics in Next 16 App Router (client-side nav doesn't fire `beforeunload`). React 19's batched state updates also mean a "I just typed something" check against state may lag.

**How to avoid:**
1. Use a positioning library (Floating UI / `@floating-ui/react`) with `flip()`, `shift()`, and `size()` middleware. Never compute popup coordinates by hand. This handles edge collisions automatically.
2. Cap popup max height at `min(50vh, viewport - 16px)` and make its content scrollable — the popup itself doesn't extend off-screen.
3. Persist popup form state to a draft store (Zustand or React state in a parent that survives the popup unmount) on every change, not just on save. Treat popup contents as "always saving as draft."
4. Before client-side navigation: register a `next/navigation` interception (`useRouter().push` wrapped) or use the `usePathname` + dirty-state check pattern. Show a "You have unsaved changes" confirm before allowing nav.
5. For browser hard-nav (close tab, reload): register a `beforeunload` handler when the draft is dirty, but do **not** rely on it as the sole save path — also debounce-save to localStorage every 1s.
6. The "click empty canvas closes all popups" rule (per mockups) must EXCLUDE the popup itself, the toolbar, the sidebar, and the drawer. A naive `onClick` on the canvas root that closes popups will fire when the user clicks inside the popup unless the popup explicitly stops propagation. Test this on the real layout, not in isolation.

**Warning signs:**
- Popup is half-cut by the bottom of the viewport.
- User reports "my note disappeared" — likely this pitfall or pitfall 6.
- Popup closes when clicking inside its title input.
- Popup ghost remains visible after scrolling its pin off-screen.

**Phase to address:**
Phase: Node popup quick view + right sidebar. Acceptance Criteria: "Given a popup is open and the user starts typing a title, when the user clicks elsewhere (canvas, another pin, a tool), then the popup closes without losing the typed text — a draft is preserved and reopens on next click."

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Persist pin coordinates as raw pixels at current zoom | "Just works" in initial dev | Coordinates break the moment a user zooms or rotates; data is unrecoverable | Never — use percentages of PDF user-space from day one |
| Skip the expo-audio config plugin and rely on runtime `setAudioModeAsync` only | One less prebuild step | Recordings die on screen lock; non-reproducible field bugs | Never for production recording — Expo Go demos only |
| Hardcoded 1-hour signed URL TTL with no refresh | Fast initial page load | Page goes stale silently; users see broken images after coffee break | Acceptable only if the app forces a reload >1× per hour (it doesn't) |
| `.upsert()` without version checks because "we'll add conflicts later" | Phase 1 ships fast | Silent data loss compounds with every multi-device session | Never for an offline-first product — version column from day one |
| Use `dangerouslySetInnerHTML` to embed the PDF as raw `<embed>` instead of react-pdf | Avoids worker setup pain | No coordinate access for pin overlay, no rotation control, browser-specific rendering | MVP-demo screenshots only |
| Skip real-device QA for audio "we'll do it before release" | Phase moves faster | The very pitfall (4, 5) we're guarding against goes undetected | Only if a device is genuinely unavailable that day — must be the next phase's first task |
| Place `pdfjs.GlobalWorkerOptions.workerSrc` in `_app.tsx` / root layout | DRY-feels-good | Module load order overwrites it intermittently; production-only failures | Never — react-pdf docs explicitly forbid this |
| Use bare `auth.uid()` (not `(select auth.uid())`) in RLS for "simplicity" | Policy reads naturally | 100x slowdown at 10k+ rows; recipe is well-known | Never — it's a copy-paste-level fix |

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Supabase Storage tus uploads | Using a 5MB or 4MB chunk size to "match S3 conventions" | Hardcode `chunkSize = 6 * 1024 * 1024` — Supabase's tus implementation rejects others silently |
| Supabase Storage signed URLs | Generating URLs for every render, every asset, on every page mount | Generate server-side, cache with expiry timestamp, refresh at 80% of TTL elapsed |
| Supabase RLS + Storage | Setting row policies but forgetting parallel storage policies | Every bucket needs `_owner_select`, `_owner_insert`, plus a viewer/share policy mirroring the row policy |
| react-pdf in Next 16 | Importing in a Server Component "because it's just a default import" | Wrap in `next/dynamic` with `{ ssr: false }`; mark the wrapping file as `'use client'` |
| react-native-pdf source URI | Mixing `file://`, `asset://`, `bundle-assets://`, and `content://` in the same code path | Document one URI scheme per platform: iOS uses `bundle-assets://` for bundled / `file://` for fetched; Android uses `bundle-assets://path/to/x.pdf` for bundled / `file://` for fetched. Never `require()` on Android |
| expo-audio + Expo Go | Testing background recording in Expo Go | Build a custom dev client; Expo Go does not enforce all OS audio policies |
| tus-js-client + Supabase | Including `Authorization: Bearer <jwt>` only in the initial request | Pass the auth header in `headers` option AND keep the session refreshed, since long uploads can outlive token expiry — refresh proactively |
| Supabase Realtime + RLS | Assuming the same RLS policies apply to Realtime subscriptions | Realtime requires explicit `realtime.send` permission in some configs and uses a different code path for filter evaluation; verify with the advisor |
| Next 16 `proxy.ts` (not `middleware.ts`) | Following 6-month-old tutorials that reference `middleware.ts` | This repo specifically uses Next 16's renamed `proxy.ts`; AGENTS.md flags this — read `node_modules/next/dist/docs/` first |

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| RLS subqueries without `(select ...)` wrapping | List page slows linearly with table size | Wrap `auth.uid()` / `auth.jwt()` in subselects; add composite indexes | Noticeable >1k walkthroughs; painful >10k |
| Render every PDF page eagerly with react-pdf `<Page>` | Memory spike, dropped scroll fps on 50+ page PDFs | Virtualise with `react-window` or react-pdf's `<Page renderMode="canvas">` only for in-viewport pages | 30+ pages on mid-tier laptop; ~10 pages on low-end |
| react-native-pdf large PDF in memory | App OOM-crashes on PDFs >100MB | Don't load full PDF as base64; always use `file://` URI; cap upload size at 50MB on web with a clear UX | iPad Pro: ~200MB. Older Android phones: 50–80MB |
| Storing master audio as a single uncompressed wav | 1GB+ files for a 90-minute walk; slow upload | Use AAC at 64–96kbps mono — original spec already requires AAC | Sessions >30 min |
| Per-render signed URL generation | Storage API rate limits, slow page loads | Server-side cache; refresh on demand | >100 assets per walkthrough |
| Sync engine processing the entire outbox sequentially | One slow row blocks all others | Parallelise with bounded concurrency (e.g. 4); separate file uploads from row syncs into different queues | Outbox > 50 items |
| No server-side pagination on the home walkthrough list | TTFB grows linearly with row count | Cursor pagination with `created_at DESC` + ID tiebreaker; limit 30 per page | >100 walkthroughs |
| Pin overlay re-renders on every scroll tick | Janky pin-following during pan | `transform: translate()` on the overlay (GPU layer) + `useSyncExternalStore` for scroll pos with frame throttling | >20 pins per page on a low-end laptop |

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Recording audio without explicit consent prompt at start | Legal exposure (two-party consent states); user trust erosion | Show a one-time "This will record audio. The other party should know." prompt before first recording. Original spec calls for an "optional warning" — make it on by default |
| Signed URLs with very long TTL (24h+) leaked via screenshot, email, or logs | Anyone with the URL can read the file for the TTL window | Keep TTL ≤ 1h for non-image assets; refresh on the client; never log signed URLs |
| Storing the master audio file in a publicly-readable bucket "for simplicity" | Site visit recordings exposed to anyone with the URL | Bucket must be private; only signed URLs; verify via Supabase advisor |
| RLS policy that reveals existence of a row via timing differences | An invitee can probe whether walkthrough X exists by signed-URL response time | Use the same code path (and same response time) for "row not found" and "row not authorized" — typically by letting RLS swallow it as 0 rows |
| Trusting the client to compute `walkthrough_id` ownership before insert | Malicious client inserts a node into someone else's walkthrough | RLS INSERT policy with `walkthroughs.owner_id = auth.uid()` check via a subquery — never trust the foreign key alone |
| Embedding raw user-uploaded PDFs in the viewer | Malicious PDF with JS exploits PDF.js bugs in the user's browser | PDF.js disables JS by default, but: keep `pdfjs-dist` updated, set `isEvalSupported: false` in `<Document options>`, run uploads through a virus scan if budget allows |
| Logging full user emails in sentry/console for debug | PII leak per GDPR/CCPA | Hash emails before logging; treat email like a password in observability |
| Mobile SQLite storing un-encrypted audio paths and shared notes | Lost/stolen device exposes session content | Use Expo SecureStore for the auth tokens at minimum; consider SQLite encryption (sqlite-cipher) for sensitive notes — out of scope this milestone but flag it |

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Pin "off by a pixel" because of CSS subpixel rounding | User feels the app is sloppy; trust erosion | Round to integer pixels in `translate()` after computing from canonical %; use `transform: translate3d(round(x,1px), round(y,1px), 0)` (CSS `round()`) for consistency |
| No persistent visual indicator that recording is active | User stops recording without realising it auto-resumed; or thinks they're recording when they aren't | Big red dot + elapsed timer in the top bar that pulses; update from a recorder heartbeat, not a stale state; show the iOS/Android system mic indicator AND your own |
| Single-popup mode silently closing a popup with unsaved changes when another pin is clicked | Lost work, user doesn't know why | Either prompt "discard changes?" or auto-save the draft and show a toast "saved as draft on Pin 3" |
| Drag-to-reposition pin with no visible drop preview | User drops pin in the wrong place and can't tell | Show a ghost outline at the original position during drag; show the new coordinate in a label that follows the cursor |
| Continuous-scroll PDF where the active floor in the left rail doesn't update as you scroll | User loses sense of which page they're on | IntersectionObserver on each page surface; update the active rail item when its page is >50% in view |
| Click-empty-canvas closes popup, but "empty" includes the toolbar/sidebar/drawer | Clicking a tool dismisses the popup the user was about to interact with | The "empty canvas" hit target must be a specific element (the page surface), not "any non-pin click" |
| Zoom controls only at the bottom-right | User on a tall monitor has to mouse all the way down for every zoom | Also bind keyboard shortcuts (`+`/`-`/`0`) and pinch zoom on trackpads; show a one-time hint |
| Mobile capture screen rotates the PDF when device rotates | Floor plan flips orientation mid-walk; pins drift | Lock orientation to portrait during recording (Expo `lockToPortrait`); offer landscape only outside an active session |
| Floor rail uses identical thumbnails for similar pages | User clicks the wrong floor | Render real PDF page thumbnails at low DPI on demand, with floor name + node count overlay |
| Long file names truncate without ellipsis | User can't tell two similarly-named walkthroughs apart | `text-overflow: ellipsis` + `title` attribute for hover; show the file extension always |
| User uploads a 200-page PDF "scanned manual" thinking it's a floor plan | App tries to render 200 pages, slows to a crawl | Page-count threshold check at upload; warn "This PDF has 200 pages — render all?" with an option to limit to first N |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **react-pdf rendering:** Often missing the worker `import.meta.url` setup in the same module as `<Document>` — verify by hard-reloading the page and checking the network tab for a successful `pdf.worker.min.mjs` request.
- [ ] **react-pdf SSR:** Often missing `next/dynamic({ ssr: false })` wrapper — verify by running `npm run build` and `next start`, then loading the page; if "DOMMatrix is not defined" appears in production, this is missing.
- [ ] **Background audio (iOS):** Often missing `UIBackgroundModes = ["audio"]` in `Info.plist` after prebuild — verify by inspecting the generated plist, not the config plugin source.
- [ ] **Background audio (Android):** Often missing `<service android:foregroundServiceType="microphone">` and `FOREGROUND_SERVICE_MICROPHONE` permission — verify the generated `AndroidManifest.xml`, not just `app.json`.
- [ ] **Audio recording recovery:** Often missing the heartbeat-and-recover logic — verify by force-killing the app mid-recording and confirming a recovery prompt on next launch.
- [ ] **Pin coordinates:** Often persisted as pixels at current zoom — verify by changing zoom and reloading; pin position must not drift.
- [ ] **Sync engine version checks:** Often skipped because "the table has `updated_at`" — verify by simulating a stale write and confirming a `sync_conflicts` row appears.
- [ ] **Tus chunk size:** Often default 5MB — verify Network tab on a real upload that chunks are exactly 6,291,456 bytes (last chunk smaller).
- [ ] **Tus session resume:** Often only works while the app is alive — verify by force-killing mid-upload and confirming the upload resumes (not restarts) on next launch.
- [ ] **RLS policy `(select ...)` wrapping:** Often missed because the policy "reads naturally" without it — verify with `EXPLAIN ANALYZE` showing `InitPlan` (not per-row eval).
- [ ] **Storage policy parity:** Often missing the viewer-side storage policy even when row policies exist — verify by signing in as an invitee and trying to fetch a signed URL for a shared walkthrough's PDF.
- [ ] **Hydration cleanliness:** Often passes in dev but fails with extensions in prod — verify with `next start` in Chrome with Grammarly OR ColorZilla installed.
- [ ] **Click-empty-canvas semantics:** Often closes popups when clicking inside the popup's input — verify by clicking the popup's title input and confirming it does NOT close.
- [ ] **Long-PDF performance:** Often fine on 5-page test PDFs and not tested on real 50-page input — verify on at least one 50+ page PDF before signoff.
- [ ] **Real-device QA:** Often skipped because simulator works — verify on at least one iPhone and one Android phone (preferably non-Pixel).
- [ ] **Encoding artifacts:** Often passes lint and shows `Â·` only in the rendered HTML — verify by viewing the rendered page in a real browser, not just typecheck (CONCERNS.md already flags this for the existing code).

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Pin coordinates persisted in pixels and zoom changed | HIGH | One-time migration: read every pin, fetch the PDF page dimensions at the zoom they were captured at (if recoverable from another field), recompute as %. If zoom is unrecoverable, ask user to re-place — flag as known data loss in changelog |
| Audio session lost mid-recording due to backgrounding | MEDIUM | The local m4a may still be partially valid. Implement a "recover partial recording" path: when launch detects orphaned session, attempt to read the file, transcode (`ffmpeg -y -err_detect ignore_err`), present to user as "we recovered N minutes" |
| Sync conflict silently overwrote field data | HIGH | Audit `walkthrough_audit_log` if exists; if not, recover from local SQLite which still has the field version. Add the version column going forward to prevent recurrence |
| RLS policy too slow at scale | LOW | Migration to add `(select ...)` wrapping is non-breaking; deploy and verify advisor turns green. Add composite indexes in the same migration |
| Tus upload orphans accumulate in storage | LOW | Run a cleanup edge function: list incomplete uploads older than 7 days, delete. Schedule weekly |
| Hydration mismatch crashes the viewer for some users | MEDIUM | Hotfix: add `suppressHydrationWarning` on root + move all `Date.now()` usage out of render. Long-term: migrate every signed-URL generation to server actions |
| 200-page PDF tanks the viewer | MEDIUM | Add a page-count cap (e.g. 100) with a friendly "PDFs over 100 pages need to be split — split this for me?" UX; no data is lost, only deferred |
| User reports "my recording is gone" | HIGH (per incident) | Have a documented script: 1) check local SQLite for session row, 2) check device filesystem at `audio/master.m4a`, 3) check Supabase `audio_recordings` by user, 4) if all empty, this is the irrecoverable case the heartbeat would have prevented — apologise, learn |
| User reports "my note disappeared after editing on web" | HIGH (per incident) | Check `sync_conflicts` for the node; if conflict was created, surface the lost version. If not, this means version-aware sync is missing — see pitfall 6 recovery |
| Hidden encoding artifacts in shipped UI | LOW | Find-and-replace; add `eslint-plugin-no-unicode-confusables` to CI |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls. Phase names are suggestive — the roadmap will name them.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| 1: react-pdf SSR | Web viewer shell + native PDF rendering | `next/dynamic({ ssr: false })` wrapper present; production build loads PDF without DOMMatrix error |
| 2: react-native-pdf gesture conflicts | Mobile canvas rebuild | Real-device pinch zoom test passes; tap-to-place doesn't fire during pan |
| 3: Coordinate drift web↔mobile | Node placement (web) + Mobile canvas (parity) | Shared `toCanonical`/`fromCanonical` helpers with snapshot tests covering rotation 0/90/180/270; round-trip pin position parity test |
| 4: iOS background audio kill | Concerns triage / background-audio validation | Real iPhone test: 30-min recording with screen lock + simulated phone call, m4a duration matches wall-clock ±10s |
| 5: Android background audio kill | Concerns triage / background-audio validation | Real non-Pixel Android test: 30-min screen-off recording, m4a matches wall-clock ±10s; manifest snapshot includes microphone FGS |
| 6: Last-write-wins sync data loss | Sync engine upgrade | Multi-device conflict scenario produces a `sync_conflicts` row, both versions preserved |
| 7: RLS subquery scale | Concerns triage (RLS performance review) | Supabase advisor green; `EXPLAIN ANALYZE` shows InitPlan; <100ms list query at 1k rows |
| 8: tus cross-session resume gap | Sync engine — file uploads | Force-kill mid-upload test resumes within one chunk of replay; chunk size = exactly 6MB |
| 9: Hydration mismatches | Web viewer shell | `next start` in Chrome with extensions installed: zero hydration errors in console |
| 10: Popup off-screen / lost work | Node popup quick view + right sidebar | Popup fits viewport at any pin position; draft preserved across popup close |

## Sources

Authoritative (HIGH confidence):
- [react-pdf README — Configure PDF.js worker, Next.js SSR guidance](https://github.com/wojtekmaj/react-pdf/blob/main/README.md) (via Context7 `/wojtekmaj/react-pdf`)
- [react-native-pdf README — source URI formats, props, gesture behaviour](https://github.com/wonday/react-native-pdf/blob/master/README.md) (via Context7 `/wonday/react-native-pdf`)
- [Expo Audio docs — background recording, foreground service, AVAudioSession](https://docs.expo.dev/versions/latest/sdk/audio) (via Context7 `/websites/expo_dev_versions_sdk`)
- [tus-js-client API & usage — fingerprint storage, RN limitation, retry behaviour](https://github.com/tus/tus-js-client/blob/main/docs/api.md) (via Context7 `/tus/tus-js-client`)
- [Supabase Resumable Uploads docs — 6MB chunk size, 24h URL expiry](https://supabase.com/docs/guides/storage/uploads/resumable-uploads)
- [Supabase RLS Performance & Best Practices](https://supabase.com/docs/guides/troubleshooting/rls-performance-and-best-practices-Z5Jjwv)
- [Supabase auth_rls_initplan advisor lint](https://supabase.com/docs/guides/database/database-advisors?queryGroups=lint&lint=0003_auth_rls_initplan)
- [Supabase Storage Access Control](https://supabase.com/docs/guides/storage/security/access-control)

Verified community + GitHub issues (MEDIUM-HIGH confidence):
- [react-pdf issue #773 — dynamic import in Next.js](https://github.com/wojtekmaj/react-pdf/issues/773)
- [react-pdf issue #1855 — pdfjs-dist worker resolution in Next 14 App Router](https://github.com/wojtekmaj/react-pdf/issues/1855)
- [react-native-pdf issue #329 — blank screen after tab navigation backgrounding](https://github.com/wonday/react-native-pdf/issues/329)
- [react-native-pdf issue #942 — RN 0.80 New Architecture compatibility](https://github.com/wonday/react-native-pdf/issues/942)
- [react-native-gesture-handler issue #2332 — pinch conflicts with nested ScrollView](https://github.com/software-mansion/react-native-gesture-handler/issues/2332)
- [react-native-gesture-handler issue #2616 — composing gestures with ScrollView](https://github.com/software-mansion/react-native-gesture-handler/issues/2616)
- [Vercel discussion #72035 — ColorZilla extension hydration error in Next 15 + React 19](https://github.com/vercel/next.js/discussions/72035)
- [expo issue #31964 — AVAudioSessionInterruptionType not handled accurately](https://github.com/expo/expo/issues/31964)
- [expo issue #30792 — audio interruption detection when app goes background](https://github.com/expo/expo/issues/30792)
- [Supabase storage issue #563 — TUS uploads fail beyond 6MB without exact chunk size](https://github.com/supabase/storage/issues/563)
- [Android Developers — Foreground service types (microphone)](https://developer.android.com/develop/background-work/services/fgs/service-types)
- [Android Developers — Restrictions on starting FGS from background](https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start)

Reference (MEDIUM confidence):
- [PDF.js examples — page viewport, devicePixelRatio handling](https://mozilla.github.io/pdf.js/examples/)
- [Apryse — PDF coordinate systems](https://apryse.com/blog/pdf-coordinates-and-pdf-processing)
- [John Resig — Sub-pixel problems in CSS](https://johnresig.com/blog/sub-pixel-problems-in-css/)
- [Sachith Dassanayake — Offline sync & conflict resolution patterns crash course (Apr 2026)](https://www.sachith.co.uk/offline-sync-conflict-resolution-patterns-crash-course-practical-guide-apr-8-2026/)
- [ObjectBox — Customizable conflict resolution for offline-first apps](https://objectbox.io/customizable-conflict-resolution-for-offline-first-apps/)

Internal:
- `C:\Users\icalvo\Documents\Codex\Walkthrough\.planning\PROJECT.md` (milestone scope, key decisions)
- `C:\Users\icalvo\Documents\Codex\Walkthrough\.planning\codebase\CONCERNS.md` (pre-existing high/medium debt)
- `C:\Users\icalvo\Documents\Codex\Walkthrough\App Description.txt` (UX direction — popup, sidebar, click-empty-canvas semantics)
- `C:\Users\icalvo\Documents\Codex\Walkthrough\AGENTS.md` (Next 16 / `proxy.ts` instruction)

---
*Pitfalls research for: mobile-first walkthrough capture (web + mobile + Supabase, this milestone)*
*Researched: 2026-04-25*
