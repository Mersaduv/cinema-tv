# Phase 1 — Test results template

Filled automatically by local spike commands; hardware rows remain manual.

## Build

| Metric | Result |
|---|---|
| Build command | `npm run build` |
| Target | `es2015` / `cssTarget: chrome53` |
| JS size (dist) | 10637 bytes (10.4 KiB) |
| CSS size (dist) | 1906 bytes (1.9 KiB) |
| Console errors on preview | _filled by script_ |

## Realtime spike (native WebSocket echo)

| Case | Result |
|---|---|
| Connect to `ws://127.0.0.1:7091` | PASS |
| Ping → pong | PASS |
| Intentional disconnect | PASS (client close in selftest) |
| Unauthorized `?unauthorized=1` close 4001 | PASS |
| Reconnect after kill server | manual |
| Laravel Reverb | **not installed yet** — deferred to Phase 4 after IIS WSS plan |
| Socket.IO | not required unless Reverb fails |

## Video

| Case | Result |
|---|---|
| Native HLS canPlayType | shown on diagnostic page |
| Sample MP4 play() | diagnostic button |
| Production HLS from `/content2` | needs CORS/host access on TV origin — Phase 2+ |
| DRM | present in backend schema; not required for spike |

## Framework / build recommendation (Phase 1)

| Choice | Recommendation |
|---|---|
| TV app framework | **Vanilla TypeScript** (no React/Preact in v1 shell) |
| Build tool | **Vite** with `es2015` target + measured production bundle |
| If Vite legacy fails on HW | evaluate Babel/Webpack legacy bundle or stricter vanilla split |
| Realtime | ADR 0001 → Reverb primary; native WS spike for diagnostics |
