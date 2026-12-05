# Cinema TV

TV SPA for Cinema (pairing + catalog), styled to match the main Cinema front.

## Scripts

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build
npm run preview
```

## Prod (Windows server LAN)

```text
http://172.27.86.14:3000/
```

Defaults on that host:

- API → `http://172.27.86.14:8005/api`
- Remote → `https://cinema.af`

Override:

```text
?api=http://172.27.86.14:8005/api&remoteBase=https://cinema.af
```

## Beta (legacy)

```text
http://172.27.86.14:5174/
```

Beta used API `:8006` and gateway `:8010` (now stopped on prod promote).

## Routes (hash)

- `#/home` `#/movies` `#/series` `#/search` `#/settings`
- `#/category/latest-movies?title=جدیدترین فیلم‌ها`
- `#/diag`

On home, the virtual-remote modal opens automatically.
