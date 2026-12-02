import type { PlaybackSource } from "./types";

const PREFIX = "cinema_tv_watch_progress:";
const MIN_RESUME_SECONDS = 30;
const COMPLETE_RATIO = 0.9;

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
  updatedAt: string;
};

function keyOf(source: Pick<PlaybackSource, "kind" | "slug" | "season" | "episode" | "mediaId" | "episodeId">): string {
  const kind = source.kind || "movie";
  if (kind === "series") {
    const ep =
      source.episodeId ||
      `${source.season ?? 0}:${source.episode ?? 0}`;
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
  if (!source.slug && !source.mediaId) return;
  if (!Number.isFinite(currentTime) || currentTime < 5) return;
  const record: ProgressRecord = {
    mediaType: source.kind || "movie",
    slug: source.slug || "",
    title: source.title,
    mediaId: source.mediaId,
    episodeId: source.episodeId,
    seasonNumber: source.season,
    episodeNumber: source.episode,
    currentTime,
    duration: Number.isFinite(duration) ? duration : 0,
    updatedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(keyOf(source), JSON.stringify(record));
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
