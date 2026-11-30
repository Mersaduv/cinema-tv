# Cinema TV

Lightweight TV SPA for `tv.cinema.af` (Phase 1–2+) plus virtual-remote pairing UI.

## Scripts

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build
npm run phase1       # build + bundle measure + websocket spike selftest
npm run ws:spike     # local ws://127.0.0.1:7091 echo server
```

## Routes (hash)

- `#/home` `#/movies` `#/series` `#/search` `#/settings`
- `#/diag` diagnostic matrix / websocket / keys / video probe
- Sidebar **ریموت** opens pairing modal (QR + 6-digit code)

## API

Default API: `http://127.0.0.1:8005/api`

Override:

```text
http://127.0.0.1:5173/?api=http://127.0.0.1:8005/api&remoteBase=http://127.0.0.1:3000
```

## Pairing

TV creates `POST /api/tv/sessions`, phone claims via `POST /api/remote/claim`.
Until Reverb is deployed, TV polls `GET /api/tv/sessions/{id}/commands`.
