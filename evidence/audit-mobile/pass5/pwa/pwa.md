# Probe 8 — PWA / install

7 Dec 2026 ~13:36 UTC. Local Vite `:5199` and Expo web `:8099`. 390×844.

| | Survey `/mobile` | Walkthru Expo web (throwaway) | Walkthru native (`app.json`) | Walkthru **web** Next |
| --- | --- | --- | --- | --- |
| `rel=manifest` | **null** | **null** | n/a (store) | `/manifest.webmanifest` |
| Manifest file | 200 JSON `display: standalone`, `start_url: "."` | `/manifest.json` and `.webmanifest` are **HTML** | n/a | linked, `start_url: "/"`, dark `#1c1c1e` |
| Service worker | `/sw.js` is **HTML**; 0 registrations | HTML; 0 registrations | n/a | (web, not this probe) |
| Icons | apple-touch `/logo192.png` (192 PNG, gold mark); `logo512.png` 512 | **none** | Expo icons | icon-192 / icon-512 |
| Theme / splash | `theme-color` `#131315` | none | **splash `#ffffff`** (white on a dark app) | theme `#131315` |
| Standalone | `display-mode` false in browser; emulating standalone does not hide chrome (no install) | same | store app | installable on web |

Survey is still not Add-to-Home-Screen installable. Same as `#2192`. Walkthru phone is a store build; the leftover is the **white splash**.
