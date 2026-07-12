# Integration prompt for Claude Code

> Paste everything below into Claude Code, with the `walkthrough-logo-kit/` folder present in the repo.

---

You have a brand logo kit at `walkthrough-logo-kit/` (read its `README.md` first — it documents every file). Integrate the **Walkthrough** logo across this monorepo. The web app is **Next.js 16 App Router + React 19 + TypeScript + Tailwind 4**; the mobile app is **Expo / React Native**.

The mark is built to inherit `currentColor` and an overridable `--wt-accent` CSS variable, so it must sit correctly on `--bg-canvas` in BOTH light and dark themes without any manual variant swapping. Do not hardcode ink colors in app code — let it inherit.

## Web (Next.js)

1. Copy `walkthrough-logo-kit/react/WalkthroughLogo.tsx` into the web app's components dir (e.g. `components/brand/WalkthroughLogo.tsx`).
2. Put the **symbol + wordmark lockup** in the app header: `<WalkthroughLogo size={28} />`. Make sure the header element it lives in has a theme text color set so the mark inherits it.
3. Wire the wordmark font: the component reads `var(--font-geist)`. If Geist is loaded via `next/font` / the `geist` package, expose `--font-geist` (e.g. map it to `--font-geist-sans`) in `globals.css` so the wordmark matches app type. Otherwise it falls back to system UI gracefully.
4. (Optional) In `globals.css`, set `--wt-accent: #e07a5e;` on `:root` and optionally a brighter `#f3a98e` under `.dark`.

## Browser tab icon (favicon) — REQUIRED

Make the **symbol alone** show up as the icon in the browser tab (Chrome, Safari, etc.). In the Next.js App Router, this is done with file-based metadata, NOT a manual `<link>` tag:

1. Copy `walkthrough-logo-kit/svg/favicon.svg` → `app/icon.svg` (App Router auto-serves this as the tab icon; it already adapts to light/dark chrome).
2. Copy `walkthrough-logo-kit/favicon.ico` → `app/favicon.ico` (legacy-browser fallback).
3. Copy `walkthrough-logo-kit/png/apple-touch-icon-180.png` → `app/apple-icon.png` (iOS home-screen / Safari).
4. Verify Next is emitting the correct `<link rel="icon">` tags into `<head>` from these files, and that no leftover default `favicon.ico` or hardcoded `<link rel="icon">` is overriding them. Confirm the new mark appears on the running dev server's browser tab.
5. For PWA: copy `png/icon-192.png` and `png/icon-512.png` into `public/` and reference them from the web manifest (`app/manifest.ts` or `manifest.webmanifest`) under `icons`.

## Mobile (Expo / React Native)

1. Ensure `react-native-svg` is installed (`npx expo install react-native-svg`).
2. Copy `walkthrough-logo-kit/react-native/WalkthroughLogo.tsx` into the mobile app's components dir.
3. Use it in the header passing the theme color explicitly (RN has no `currentColor`): `<WalkthroughLogo size={28} color={themeForegroundColor} />`. Accent defaults to brand terracotta.
4. App icon: copy `png/app-icon-1024.png` into the mobile assets and point `app.json` → `expo.icon` at it. (It already has safe padding on the brand canvas; Expo handles platform masking.)

## Done means
- Header shows the symbol + "Walkthrough" wordmark on web and mobile, legible in light and dark.
- The Constellation symbol is the favicon visible on the Chrome tab, and `app/icon.svg` + `app/favicon.ico` + `app/apple-icon.png` are all wired with no stale default overriding them.
- No hardcoded foreground colors on the mark in web code (it inherits `currentColor`).

Report back which files you created/moved and paste the final `<head>` icon tags Next generated so I can confirm the tab icon is correct.
