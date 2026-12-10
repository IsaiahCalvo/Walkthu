# W4 live Walkthru Expo web (10 Dec 2026)

Throwaway Expo web on this VM: `127.0.0.1:8099` (never pushed). Mock Supabase `127.0.0.1:54521`. Docker is not installed, so real local Supabase `:54421` could not start. Guest / made-up data only (`audit@local.test`, Cedar Studio QA). Walkthu `master` `29e3048e`.

| Probe | Timing | Result |
| --- | --- | --- |
| 4 pen vs touch | nav **1333 ms**, probe **3043 ms** | Finger 10×10 **inks**. Palm 42×44 **ignored**. Pen **inks**. Tray: Pen / Line / Arrow / Callout / Eraser. **No highlighter.** |
| 5 big PDF | reject **2574 ms**; 52p inject **1572 ms**; 109 MB inject **3206 ms** | Product **10 MB** gate rejects 109,223,025 B. Bypass injects **145,630,735** JS bytes (`window.renderPlanPreview(entire base64)`). Heap **672 MB**. |
| 6 parity | home **1315 ms**; Projects **775 ms**; Templates **757 ms**; Account→Settings **1652 ms**; open plan **1358 ms** | Documents / Projects / Templates. Settings from avatar. New **63×28**. Rail chips **28×28**. Draw tools match probe 4. Tablet 820 still phone chrome + bottom tabs. |

Do not file duplicates. Comments on `#786` `#841` `#1006` `#823`.
