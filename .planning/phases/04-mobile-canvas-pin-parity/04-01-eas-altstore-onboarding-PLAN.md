---
phase: 04-mobile-canvas-pin-parity
plan: 01
type: setup
wave: 1
depends_on: []
files_modified:
  - apps/mobile/eas.json
  - apps/mobile/app.json
autonomous: false
ui hint: yes
requirements:
  - "MOB-prep: real-device test loop on personal iPhone, free of $99 fee"
---

# Plan 04-01 — EAS + AltStore Dev Loop Onboarding (iPhone, Windows, free Apple ID)

## ## autonomous: false
## ## ui hint: yes

## Goal

Stand up a working "edit on Windows → see changes on the user's personal iPhone" feedback loop **without paying the $99 Apple Developer Program fee**. Every Phase 4 plan after this one assumes this loop works — without it, mobile pin-layer development can't be validated on real hardware.

The chain is:

1. **Free Apple ID** signs the build (Personal Team certificate, 7-day expiry, 3-app cap, 10-app/week churn limit).
2. **EAS Build** (Expo cloud build farm) compiles the iOS dev client `.ipa` — no Mac needed.
3. **AltStore Classic** on Windows installs the `.ipa` on the iPhone over Wi-Fi and **auto-refreshes the 7-day signing certificate** in the background as long as AltServer is running on the PC.
4. **`expo start --dev-client`** on the laptop streams JS bundles to the phone over Wi-Fi for hot-reload of all non-native code.

After Plan 04-01 lands, the user can change a `.tsx` file on the laptop and see it on the phone within seconds without rebuilding.

## Why AltStore Classic over Sideloadly / SideStore

- **Sideloadly**: simplest first install but **no auto-refresh** — every 7 days the user must manually re-install. Wrong fit for an active dev loop.
- **SideStore**: untethered (no persistent PC server) but newer / less polished, and the WireGuard-based on-device refresh adds a moving part to debug.
- **AltStore Classic**: AltServer on the PC silently re-signs the dev client every 7 days as long as the phone and PC share Wi-Fi. Heavier setup (iTunes Win32 + iCloud for Windows) but the daily DX is "just works."

Sources: [AltStore vs Sideloadly vs SideStore comparison](https://ios18apps.com/altstore-vs-sideloadly-vs-sidestore/), [AltStore Windows install guide](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows).

## Inputs (read before implementing)

- `apps/mobile/package.json` — confirms Expo SDK 55, EAS-managed.
- `apps/mobile/app.json` — confirms bundle identifier; AltStore re-uses it.
- `apps/mobile/eas.json` — current `development` profile.
- `.planning/ROADMAP.md` Phase 4 goal.
- `~/.claude/CLAUDE-project-conventions.md` — project conventions.

## Outputs (files modified)

| Path | Action |
|------|--------|
| `apps/mobile/eas.json` | MODIFY — confirm `development` profile has `developmentClient: true`, `distribution: "internal"`, no `simulator: true`. |
| `apps/mobile/app.json` | MODIFY (only if needed) — confirm `ios.bundleIdentifier` is set; AltStore needs a stable bundle ID. |
| `.claudehelper/eas-altstore-runbook.md` | CREATE — step-by-step runbook the user follows by hand the first time + each time the dev client needs rebuilding. |

## Tasks

### Task 1 — Free Apple ID prep (user action)

**Action (user, on iPhone / web):**

1. Confirm or create an Apple ID at appleid.apple.com. Two-factor auth must be enabled (Apple requires it for free dev signing).
2. Sign into the Apple ID on the iPhone: Settings → Apple ID → confirm.
3. (Optional) Sign into developer.apple.com **with the same Apple ID** and accept the free developer agreement. This is what creates the free Personal Team. Some EAS flows trigger this automatically on first build.

**Verify:**
- Apple ID has 2FA on.
- iPhone iOS version ≥ 17 (Apple's free dev signing needs this).

**Done:**
- User has Apple ID credentials ready to type into EAS CLI in Task 4.

---

### Task 2 — Install Windows-side prerequisites (user action)

**Action (user, on Windows laptop):**

1. **iTunes (Win32 build, NOT Microsoft Store version)** from `apple.com/itunes/download/win64`. AltStore needs the Win32 mobile-device service, which the MS Store package doesn't expose.
2. **iCloud for Windows (Win32 build, NOT Microsoft Store version)** from the same page.
3. **AltServer for Windows** from `altstore.io/download` — extract `AltInstaller.zip`, run `Setup.exe`.
4. **Node.js 20.x + EAS CLI**: from a fresh PowerShell, `npm i -g eas-cli`. Confirm `eas --version`.
5. (Optional but recommended) **iPhone-on-Wi-Fi** sanity check: in iTunes, enable "Sync with this iPhone over Wi-Fi" so AltServer can talk to the phone without a cable after the first install.

**Verify:**
- `where altserver` resolves OR AltServer task-tray icon visible.
- `iTunes` opens and recognizes the iPhone over USB.
- `eas --version` ≥ 13.x.

**Done:**
- All five Windows-side dependencies installed.

---

### Task 3 — Confirm `eas.json` development profile (Claude action)

**Files:** `apps/mobile/eas.json`

**Action:**

1. Read the current `eas.json`.
2. Ensure the `development` profile contains AT LEAST:
   ```json
   {
     "build": {
       "development": {
         "developmentClient": true,
         "distribution": "internal",
         "ios": {
           "buildConfiguration": "Debug"
         }
       }
     }
   }
   ```
3. If the profile is missing or wrong, edit it. Do NOT add `"simulator": true` — we want a device build.
4. Confirm `apps/mobile/app.json` has a stable `ios.bundleIdentifier` (e.g. `com.walkthrough.app`). AltStore uses this as the install key — changing it later forces a clean re-install.

**Verify:**
- `cat apps/mobile/eas.json` shows the development profile above.
- `cat apps/mobile/app.json | grep bundleIdentifier` returns a string.

**Done:**
- `eas.json` ready for Task 4's first build.

---

### Task 4 — First EAS Build with free Apple ID (user action, Claude-guided)

**Action (user, on Windows laptop):**

1. From repo root: `cd apps/mobile`.
2. `eas login` — paste Expo account credentials. (Free Expo account; not Apple.)
3. `eas device:create` — opens a registration link. Open the link **on the iPhone**, install the resulting profile via Settings → General → VPN & Device Management. This binds the iPhone's UDID to the Personal Team.
4. `eas build --profile development --platform ios` — when prompted:
   - "Do you want to log in to your Apple account?" → **Yes**.
   - Apple ID + 2FA code. EAS provisions a free Personal Team certificate + dev provisioning profile bound to the phone registered in step 3.
   - Wait ~10–20 min for the cloud build. EAS gives a URL when done.
5. Download the `.ipa` from the EAS build URL.

**Verify:**
- EAS build URL shows status "Finished".
- `.ipa` file ≥ 5 MB downloaded to `Downloads/`.

**Done:**
- First dev client `.ipa` exists on disk.

**Failure modes to flag in runbook:**
- "No iPhone registered" → re-run step 3.
- "Free Apple ID limit hit (10 apps in 7 days)" → wait or use a second Apple ID.
- "EAS free build minutes exhausted" → wait until the next monthly reset OR pay $19 for one-off priority queue.

---

### Task 5 — Install via AltStore + first dev-loop test (user action)

**Action (user):**

1. Connect iPhone to PC via USB. Trust prompt on phone → Trust.
2. Right-click AltServer in Windows task tray → **Install AltStore** → pick the iPhone → enter the same free Apple ID. This installs the AltStore *app* on the phone (one of the 3-app slots; expect a 7-day refresh cycle on AltStore itself).
3. On the iPhone: Settings → General → VPN & Device Management → trust the AltStore Personal Team developer cert.
4. Open AltStore on the iPhone → **My Apps** tab → tap the `+` button → AirDrop OR Files-share the `.ipa` from the laptop to the phone, OR drop the `.ipa` into the AltStore "Inbox" folder via Finder/iTunes file sharing → AltStore will install it as the second of three sideload slots.
5. Trust this second cert too (Settings → General → VPN & Device Management).
6. Open the dev client app on the phone — it should show the "Enter URL or scan QR" Expo dev menu.
7. From the laptop: `cd apps/mobile && npx expo start --dev-client`.
8. Scan the laptop QR code from the dev client → JS bundle streams over Wi-Fi → app boots into the live walkthrough screen.

**Verify (the loop is real):**
- Edit `apps/mobile/src/App.tsx` — add an obvious visible string. Save.
- Within 2 seconds the phone shows the new string (HMR / Fast Refresh).

**Done:**
- User has confirmed laptop-edit → phone-update loop works without re-building.

---

### Task 6 — Write the runbook (Claude action)

**Files:** `.claudehelper/eas-altstore-runbook.md` (NEW)

**Action:**

Write a one-page runbook the user can revisit each time the dev client expires (every 7 days) or each time native deps change (which forces a rebuild). Include:

- **Daily loop (no rebuild):** `cd apps/mobile && npx expo start --dev-client`. Phone reconnects via QR or via "previously connected" entry.
- **Weekly refresh (signing only, no rebuild):** make sure AltServer is running and PC + phone share Wi-Fi. AltStore auto-refreshes within 24h. To force: open AltStore → My Apps → tap the refresh icon next to the dev client.
- **Native rebuild (when `app.json` plugins / native deps change):** `eas build --profile development --platform ios` → install fresh `.ipa` via AltStore (this evicts the previous version into a new sideload slot).
- **Apple ID app-cap escape valve:** if you hit the 3-app or 10-app/week wall, sign out of the Apple ID under Settings → General → VPN & Device Management → Personal Team → Delete App, OR rotate to a second Apple ID.

**Verify:**
- File exists, ≤ 200 lines, uses bash code fences for commands.
- All file paths absolute or rooted at `apps/mobile`.

**Done:**
- `eas-altstore-runbook.md` saved; user can self-serve the weekly refresh from it without re-asking Claude.

## Test Plan

| Type | Command / Action | Scope |
|------|------------------|-------|
| EAS profile | `cat apps/mobile/eas.json` | `development` profile present, `developmentClient: true`, no `simulator: true` |
| First build | `eas build --profile development --platform ios` | Cloud build status "Finished"; `.ipa` downloadable |
| Install | AltStore "My Apps" shows the dev client | App opens to Expo dev menu on phone |
| Loop | Edit `apps/mobile/src/App.tsx`, save | Phone reflects within 2 seconds via Fast Refresh |
| Re-sign | Wait 7 days OR force-refresh in AltStore | App still launches without an "Untrusted Developer" error |

## Dependencies

- None — this is the bootstrap plan for Phase 4. All other Phase 4 plans (04-02 onward, mobile canvas + pin parity) depend on this.

## Acceptance Criteria

- **Given** the user is on Windows with no paid Apple Developer account, **when** they edit a `.tsx` file in `apps/mobile/src/`, **then** the change is visible on their personal iPhone within 5 seconds without re-building.
- **Given** seven days have passed since the last EAS build, **when** AltServer was running and the phone shared Wi-Fi with the PC, **then** the dev client app still launches without a manual rebuild.
- **Given** native deps change (e.g. `react-native-pdf` is added in Phase 4 Plan 02), **when** the user runs `eas build --profile development --platform ios` and re-installs via AltStore, **then** the new dev client launches with the new native module available.

## DO NOT CHANGE

- `apps/mobile/src/**` — no app code edits in this plan; everything here is config + tooling.
- `apps/web/**` — Phase 03.5 surface is locked.
- `supabase/migrations/**` — no schema changes.
- Any Phase 1–3 plan files.

## Open Issues / Notes

1. **EAS free tier minutes** — Expo's free tier provides limited build minutes per month. If the user rebuilds heavily during Phase 4 (every native dep change), they may hit the cap. Escape valves: (a) wait for monthly reset, (b) buy one-off priority builds (~$19), (c) build locally if the user later acquires a Mac. Flag this risk in the runbook.
2. **iOS Personal Team capability gaps** — push notifications, associated domains, and CarPlay don't work on free signing. None are in Phase 4 scope, but flag for Phase 5+ in case audio-recording background mode hits a Personal Team restriction.
3. **AltStore PAL is EU-only** — confirmed via 2026 web research. Don't accidentally point the user at PAL; AltStore Classic is the right install.
4. **iPhone iOS minimum** — Apple raised the free signing baseline in 2024. iOS 17+ assumed; confirm the user's phone meets it before Task 1.
5. **Plan 04-02 prerequisite** — `react-native-pdf` adds a native dep, which means a fresh `eas build` after install. Coordinate with whoever scopes 04-02 so it lists "rebuild dev client" as a sub-task.
