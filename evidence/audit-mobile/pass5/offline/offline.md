# Probe 6 — airplane mid-capture, then reconnect

7 Dec 2026 ~12:46 UTC. 390×844. Playwright `context.setOffline` (browser airplane). Local stacks stayed up. Draw on, cut the network mid-stroke, finish the stroke, draw one more offline, go back online.

## Lost or duplicated?

| | Survey `/mobile` | Walkthru Expo web |
| --- | --- | --- |
| Online stroke | +2 longPaths | +1 path |
| Mid-airplane stroke (cut during drag) | +2, kept | +1, kept |
| Extra offline stroke | +2, kept | +1, kept |
| Reconnect / settle | **0** | **0** |
| Lost | no | no |
| Duplicated | no | no |

Three Walkthru zigzags stay three. Survey’s extra red zigzags stay; pathChars unchanged after reconnect.

Walkthru `#611` (closed: slow reconnect throws away an offline mark) **did not reproduce**.

## Banners

| | Survey | Walkthru plan |
| --- | --- | --- |
| Airplane | “You are offline. Keep working: your changes are saved on this device…” | **none** |
| Reconnect | “You are back online. Your changes are syncing.” | **none** |

Walkthru’s “Offline. Local capture remains queued.” is `DASHBOARD_OFFLINE_MESSAGE` on home pull-to-refresh only (`dashboardRefresh.ts`). `PlanView` has no NetInfo banner. Spec: banner + local save + sync, on the plan.

Pictures: `pair-airplane.png`, `pair-reconnect.png`.
