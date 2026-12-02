import { apiGet } from "../lib/api";
import { mediaUrl } from "../lib/mediaUrl";
import type { AdjacentEpisode, AudioTrackOption, PlaybackSource } from "./types";

type PlaybackFields = {
  id?: string | number;
  hls_url?: string | null;
  progressive_url?: string | null;
  video_url?: string | null;
  master_playlist_url?: string | null;
  subtitle_url?: string | null;
  dubbed_audio_url?: string | null;
  audio_tracks?: Array<{
    name?: string;
    language?: string;
    type?: string;
    url?: string | null;
  }>;
  next_episode?: Record<string, unknown> | null;
  prev_episode?: Record<string, unknown> | null;
  episode?: Record<string, unknown> | null;
  series?: Record<string, unknown> | null;
  poster_url?: string | null;
};

type PlaybackPayload = PlaybackFields & {
  playback?: PlaybackFields;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function str(...values: unknown[]): string {
  for (const v of values) {
    if (v === undefined || v === null || v === "") continue;
    return String(v);
  }
  return "";
}

function mapAdjacent(raw: unknown): AdjacentEpisode | null {
  const row = asRecord(raw);
  if (!row || Object.keys(row).length === 0) return null;
  const season = Number(row.season_number ?? row.season ?? 0);
  const episode = Number(row.episode_number ?? row.episode ?? 0);
  if (!season || !episode) return null;
  const title = str(row.title, row.name, `قسمت ${episode}`);
  return {
    season,
    episode,
    title,
    hlsUrl: str(row.hls_url) || null,
    progressiveUrl: str(row.video_url, row.progressive_url) || null,
  };
}

function mapAudioTracks(
  raw: PlaybackFields["audio_tracks"],
  dubbedUrl: string | null,
): AudioTrackOption[] {
  const out: AudioTrackOption[] = [];
  for (const track of raw || []) {
    const type =
      track.type === "dubbed" ? "dubbed" : track.type === "original" ? "original" : "manifest";
    out.push({
      id: `${type}-${track.language || track.name || out.length}`,
      label: track.name || (type === "dubbed" ? "دوبله فارسی" : "زبان اصلی"),
      language: track.language,
      type,
      url: track.url || (type === "dubbed" ? dubbedUrl : null),
    });
  }
  return out;
}

function pickPlayback(data: PlaybackPayload | undefined): {
  hlsUrl: string | null;
  progressiveUrl: string | null;
  subtitleUrl: string | null;
  dubbedAudioUrl: string | null;
  audioTracks: AudioTrackOption[];
  nextEpisode: AdjacentEpisode | null;
  prevEpisode: AdjacentEpisode | null;
  mediaId?: string;
  episodeId?: string;
  posterUrl?: string | null;
} {
  const pb: PlaybackFields = data?.playback || data || {};
  const hlsUrl = str(pb.hls_url, pb.master_playlist_url) || null;
  const progressiveUrl = str(pb.progressive_url, pb.video_url) || null;
  const subtitleUrl = mediaUrl(pb.subtitle_url) || null;
  const dubbedAudioUrl = mediaUrl(pb.dubbed_audio_url) || null;
  const episode = asRecord(pb.episode);
  const series = asRecord(pb.series);
  return {
    hlsUrl: hlsUrl ? mediaUrl(hlsUrl) || hlsUrl : null,
    progressiveUrl: progressiveUrl ? mediaUrl(progressiveUrl) || progressiveUrl : null,
    subtitleUrl,
    dubbedAudioUrl,
    audioTracks: mapAudioTracks(pb.audio_tracks, dubbedAudioUrl),
    nextEpisode: mapAdjacent(pb.next_episode),
    prevEpisode: mapAdjacent(pb.prev_episode),
    mediaId: str(pb.id, series.id) || undefined,
    episodeId: str(episode.id) || undefined,
    posterUrl: mediaUrl(pb.poster_url || series.poster_url) || null,
  };
}

export async function fetchMoviePlayback(slug: string, title: string): Promise<PlaybackSource> {
  const result = await apiGet<PlaybackPayload>(`/movies/${encodeURIComponent(slug)}/playback`);
  if (!result.ok) throw new Error(result.message || "دریافت پخش ناموفق بود");
  const urls = pickPlayback(result.data);
  return {
    title,
    kind: "movie",
    slug,
    mediaId: urls.mediaId,
    hlsUrl: urls.hlsUrl,
    progressiveUrl: urls.progressiveUrl,
    subtitleUrl: urls.subtitleUrl,
    dubbedAudioUrl: urls.dubbedAudioUrl,
    audioTracks: urls.audioTracks,
    posterUrl: urls.posterUrl,
  };
}

export async function fetchSeriesEpisodePlayback(
  slug: string,
  title: string,
  season: number,
  episode: number,
): Promise<PlaybackSource> {
  const q = new URLSearchParams({
    season: String(season),
    episode: String(episode),
  });
  const result = await apiGet<PlaybackPayload>(
    `/series/${encodeURIComponent(slug)}/playback?${q.toString()}`,
  );
  if (!result.ok) throw new Error(result.message || "دریافت پخش ناموفق بود");
  const urls = pickPlayback(result.data);
  const epTitle =
    title ||
    str(asRecord(result.data?.playback?.episode || result.data?.episode).title) ||
    `قسمت ${episode}`;
  return {
    title: epTitle,
    kind: "series",
    slug,
    season,
    episode,
    mediaId: urls.mediaId,
    episodeId: urls.episodeId,
    hlsUrl: urls.hlsUrl,
    progressiveUrl: urls.progressiveUrl,
    subtitleUrl: urls.subtitleUrl,
    dubbedAudioUrl: urls.dubbedAudioUrl,
    audioTracks: urls.audioTracks,
    posterUrl: urls.posterUrl,
    nextEpisode: urls.nextEpisode,
    prevEpisode: urls.prevEpisode,
  };
}

export function sourceFromDirectUrl(
  title: string,
  url: string,
  kind: PlaybackSource["kind"] = "trailer",
): PlaybackSource {
  const resolved = mediaUrl(url) || url;
  const isHls = /\.m3u8(\?|$)/i.test(resolved);
  return {
    title,
    kind,
    hlsUrl: isHls ? resolved : null,
    progressiveUrl: isHls ? null : resolved,
  };
}
