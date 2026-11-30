# Phase 1 — Compatibility matrix (Cinema TV)

This matrix starts from **code probes + Playwright UA emulation**.  
Physical TV rows must be filled after hardware testing. Do not treat emulation as proof.

| Device / engine | UA / Chrome | WebSocket | Fetch | Promise | URL / Params | Storage | MSE | Native HLS | Flex | Grid | object-fit | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Desktop Chrome (dev host) | host browser | probe | probe | probe | probe | probe | probe | probe | probe | probe | probe | Run `/` diagnostic locally |
| Samsung Tizen (emulated) | Chrome/56 (`e2e` UA) | expected yes | yes | yes | yes* | yes | fragile | often no | yes | limited | limited | Next app already targets this UA in smoke tests |
| LG webOS (emulated) | Chrome/79 | expected yes | yes | yes | yes | yes | usually yes | maybe | yes | yes | yes | Prefer hls.js when MSE ok |
| Android TV browser | varies | TBD HW | TBD | TBD | TBD | TBD | TBD | TBD | TBD | TBD | TBD | Hardware required |
| Physical TV #1 | _fill_ |  |  |  |  |  |  |  |  |  |  | Owner test |
| Physical TV #2 | _fill_ |  |  |  |  |  |  |  |  |  |  | Owner test |

\*URLSearchParams: polyfill only if Chrome &lt; 49 class appears in hardware results.

## QR-related APIs

| API | TV role | Remote (phone) role |
|---|---|---|
| BarcodeDetector | Not required (TV displays QR) | Optional; manual code always available |
| Camera / getUserMedia | No | Optional for scan flow on `/remote` |

## Keyboard / remote keys to verify on hardware

| Key | Expected JS | Known risk |
|---|---|---|
| ArrowUp/Down/Left/Right | `keydown` / `keyup` | None usually |
| Enter / OK | `Enter` or keyCode 13 | Some remotes send only keydown |
| Back | Escape / XF86Back / 10009 / 461 | OS may intercept before JS |
| Media Play/Pause | MediaPlayPause | Not always exposed to browser |
| Color keys | device-specific | Optional |

## Polyfill stance

Do **not** add polyfills preemptively. Add only after a failed hardware/probe row for:

- `Promise` / `fetch` (very old)
- `URLSearchParams`
- CSS Grid → already planning Flex-first TV layout
