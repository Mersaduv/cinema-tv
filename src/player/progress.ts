import type { PlaybackSource } from "./types";

const PREFIX = "cinema_tv_watch_progress:";
/** Save to history after a few seconds of real playback (tv.movie.af-style). */
const MIN_SAVE_SECONDS = 3;
const MIN_RESUME_SECONDS = 30;
const COMPLETE_RATIO = 0.9;
const MAX_HISTORY = 48;

export type ProgressRecord = {
  mediaType: "movie" | "series" | "trailer";
  slug: string;
  title: string;
  mediaId?: string;
  episodeId?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  currentTime: number;
  duration: number;
  posterUrl?: string | null;
  updatedAt: string;
};

function keyOf(
  source: Pick<
    PlaybackSource,
    "kind" | "slug" | "season" | "episode" | "mediaId" | "episodeId"
  >,
): string {
  const kind = source.kind || "movie";
  if (kind === "series") {
    const ep = source.episodeId || `${source.season ?? 0}:${source.episode ?? 0}`;
    return `${PREFIX}series:${source.slug || source.mediaId || "x"}:ep:${ep}`;
  }
  return `${PREFIX}movie:${source.slug || source.mediaId || "x"}`;
}

export function readProgress(source: PlaybackSource): ProgressRecord | null {
  try {
    const raw = window.localStorage.getItem(keyOf(source));
    if (!raw) return null;
    return JSON.parse(raw) as ProgressRecord;
  } catch {
    return null;
  }
}

export function resumeTimeFor(source: PlaybackSource): number {
  if (typeof source.startAt === "number" && source.startAt > MIN_RESUME_SECONDS) {
    return source.startAt;
  }
  const row = readProgress(source);
  if (!row) return 0;
  if (!row.duration || row.duration <= 0) {
    return row.currentTime >= MIN_RESUME_SECONDS ? row.currentTime : 0;
  }
  const ratio = row.currentTime / row.duration;
  if (row.currentTime < MIN_RESUME_SECONDS || ratio >= COMPLETE_RATIO) return 0;
  return row.currentTime;
}

export function writeProgress(
  source: PlaybackSource,
  currentTime: number,
  duration: number,
): void {
  if (source.kind === "trailer") return;
  if (!source.slug && !source.mediaId) return;
  if (!Number.isFinite(currentTime) || currentTime < MIN_SAVE_SECONDS) return;

  const existing = readProgress(source);
  const record: ProgressRecord = {
    mediaType: source.kind === "series" ? "series" : "movie",
    slug: source.slug || existing?.slug || "",
    title: source.title || existing?.title || "بدون عنوان",
    mediaId: source.mediaId || existing?.mediaId,
    episodeId: source.episodeId || existing?.episodeId,
    seasonNumber: source.season ?? existing?.seasonNumber,
    episodeNumber: source.episode ?? existing?.episodeNumber,
    currentTime,
    duration: Number.isFinite(duration) ? duration : existing?.duration || 0,
    posterUrl: source.posterUrl || existing?.posterUrl || null,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(keyOf(source), JSON.stringify(record));
    pruneHistoryKeys();
  } catch {
    /* quota — ignore */
  }
}

export function clearProgress(source: PlaybackSource): void {
  try {
    window.localStorage.removeItem(keyOf(source));
  } catch {
    /* ignore */
  }
}

function pruneHistoryKeys(): void {
  const rows = listWatchHistory(200);
  if (rows.length <= MAX_HISTORY) return;
  for (const row of rows.slice(MAX_HISTORY)) {
    try {
      if (row.storageKey) window.localStorage.removeItem(row.storageKey);
    } catch {
      /* ignore */
    }
  }
}

export type WatchHistoryItem = ProgressRecord & {
  storageKey: string;
  percent: number;
  href: string;
};

/** All locally saved watch sessions, newest first (for تاریخچه تماشا). */
export function listWatchHistory(limit = MAX_HISTORY): WatchHistoryItem[] {
  const out: WatchHistoryItem[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith(PREFIX)) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      let row: ProgressRecord;
      try {
        row = JSON.parse(raw) as ProgressRecord;
      } catch {
        continue;
      }
      if (!row || row.mediaType === "trailer") continue;
      if (!row.slug && !row.mediaId) continue;
      if (!Number.isFinite(row.currentTime) || row.currentTime < MIN_SAVE_SECONDS) continue;

      const slug = row.slug || String(row.mediaId || "");
      const href =
        row.mediaType === "series"
          ? `#/series-detail/${encodeURIComponent(slug)}`
          : `#/movie/${encodeURIComponent(slug)}`;
      const percent =
        row.duration > 0
          ? Math.max(1, Math.min(99, Math.round((row.currentTime / row.duration) * 100)))
          : 0;

      out.push({
        ...row,
        slug,
        storageKey: key,
        percent,
        href,
      });
    }
  } catch {
    return [];
  }

  return out
    .sort((a, b) => Date.parse(b.updatedAt || "") - Date.parse(a.updatedAt || ""))
    .slice(0, limit);
}
