# Cinema TV

TV SPA for Cinema (pairing + catalog), styled to match the main Cinema front.

## Scripts

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run build
npm run preview
```

## Beta (Windows server)

```text
http://172.27.86.14:5174/
```

Defaults on that host:

- API → `http://172.27.86.14:8006/api`
- Remote → `http://172.27.86.14:8010/remote`

Override:

```text
?api=http://172.27.86.14:8006/api&remoteBase=http://172.27.86.14:8010
```

## Routes (hash)

- `#/home` `#/movies` `#/series` `#/search` `#/settings`
- `#/category/latest-movies?title=جدیدترین فیلم‌ها`
- `#/diag`

On home, the virtual-remote modal opens automatically.
