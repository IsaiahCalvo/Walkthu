# Walkthrough — Logo Kit

The **Constellation** mark: a 3×3 lattice with one active "you are here" node.
Everything is built to run off your theme — the symbol inherits `currentColor`
so it works on `--bg-canvas` in light or dark, and the terracotta accent is
overridable via the `--wt-accent` CSS variable.

**Brand colors**
- Accent (active node): `#e07a5e`  · brighter-on-dark option: `#f3a98e`
- Ink (light bg): `#1a1d26`  · Ink (dark bg): `#e8ebf5`
- Canvas (dark): `#14171f`  · Canvas (light): `#f5f1e9`

---

## What's in here

```
svg/
  walkthrough-symbol.svg        ← MASTER. Adaptive (currentColor + --wt-accent).
  walkthrough-symbol-light.svg  ← color-locked dark ink (for light surfaces)
  walkthrough-symbol-dark.svg   ← color-locked light ink (for dark surfaces)
  walkthrough-symbol-mono.svg   ← single-color (stamp / emboss / disabled)
  walkthrough-lockup.svg        ← symbol + "Walkthrough" wordmark (live Geist text)
  walkthrough-lockup-outlined.svg ← same lockup, wordmark OUTLINED — no webfont needed
  favicon.svg                   ← symbol, simplified for small sizes, auto light/dark
favicon.ico                      ← multi-size .ico (16/32/48) for legacy browsers
png/
  symbol-on-light-512/1024.png  ← transparent, dark ink
  symbol-on-dark-512/1024.png   ← transparent, light ink
  favicon-16/32/48.png          ← raster favicon fallback
  apple-touch-icon-180.png      ← iOS home screen
  icon-192.png, icon-512.png    ← PWA / Android manifest
  app-icon-1024.png             ← Expo app icon source
react/WalkthroughLogo.tsx        ← web component (Next.js / React 19 / TS)
react-native/WalkthroughLogo.tsx ← Expo / React Native component
```

Prefer the **components** in app code and the **SVGs** for everything else.
Reach for PNGs only where SVG isn't accepted (some manifests, app stores).

---

## Web — Next.js 16 App Router + React 19 + Tailwind 4

**1. Drop in the component**
```
cp react/WalkthroughLogo.tsx  <web>/components/brand/WalkthroughLogo.tsx
```

**2. Header lockup**
```tsx
import { WalkthroughLogo } from '@/components/brand/WalkthroughLogo';

<header className="text-[var(--fg)]">
  <WalkthroughLogo size={28} />            {/* symbol + wordmark */}
  {/* or */}
  <WalkthroughLogo variant="symbol" />     {/* symbol only */}
</header>
```
The mark inherits `color`, so anywhere your text is legible, the logo is too.
It already works on `--bg-canvas` in both themes — no variant swapping needed.

**3. (optional) Retint the accent per theme** — in `globals.css`:
```css
:root { --wt-accent: #e07a5e; }
.dark { --wt-accent: #f3a98e; }   /* slightly brighter on dark, if you like */
```

**4. Wordmark font** — the component uses `var(--font-geist)` with a system
fallback. If you load Geist via `next/font`, expose it:
```tsx
// layout.tsx
import { GeistSans } from 'geist/font/sans';
<html className={GeistSans.variable}> {/* sets --font-geist-sans */}
```
then set `--font-geist: var(--font-geist-sans)` (or edit the one line in the component).

**5. Favicon + manifest** — copy `favicon.svg` and the icon PNGs into `app/`:
```
cp svg/favicon.svg            <web>/app/icon.svg
cp png/apple-touch-icon-180.png <web>/app/apple-icon.png
```
Next's App Router auto-wires `app/icon.svg` and `app/apple-icon.png`. For PWA,
in `app/manifest.ts` point `icons` at `/icon-192.png` and `/icon-512.png`
(copy those into `public/`).

---

## Mobile — Expo / React Native

**1. Component** (needs `react-native-svg`):
```
npx expo install react-native-svg
cp react-native/WalkthroughLogo.tsx  <mobile>/components/WalkthroughLogo.tsx
```
```tsx
import { useTheme } from '@react-navigation/native'; // or your theme hook
const { colors } = useTheme();

<WalkthroughLogo color={colors.text} size={28} />
```
RN has no `currentColor`, so pass `color` from your theme; `accent` defaults to
the brand terracotta.

**2. App icon** — point `app.json` at the 1024 source:
```json
{ "expo": { "icon": "./assets/app-icon-1024.png" } }
```
(copy `png/app-icon-1024.png` into your assets). It already has safe padding on
the brand canvas; Expo handles the platform masking.

---

## Notes
- **Two lockup SVGs:** `walkthrough-lockup.svg` keeps the wordmark as **live
  Geist text** (editable, but needs the Geist webfont where it renders).
  `walkthrough-lockup-outlined.svg` has the wordmark **converted to vector
  paths** (Geist SemiBold) — it renders identically anywhere with zero font
  dependency: `<img>`, CSS background, email, print, Illustrator. Use the
  outlined one for portable/marketing assets; use the React component in app UI.
- **`favicon.ico`** is a real multi-resolution icon (16/32/48) for legacy
  browsers and tools that still ask for `.ico`. Modern browsers will prefer
  `favicon.svg`. In Next's App Router, dropping `favicon.ico` in `app/` is
  auto-wired; `app/icon.svg` takes precedence where supported.
