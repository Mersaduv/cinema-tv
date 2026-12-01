import { apiGet } from "../lib/api";
import type { PlaybackSource } from "./types";

type PlaybackFields = {
  hls_url?: string | null;
  progressive_url?: string | null;
  video_url?: string | null;
  master_playlist_url?: string | null;
  subtitle_url?: string | null;
  dubbed_audio_url?: string | null;
};

type PlaybackPayload = PlaybackFields & {
  playback?: PlaybackFields;
};

function pickPlayback(data: PlaybackPayload | undefined): {
  hlsUrl: string | null;
  progressiveUrl: string | null;
  subtitleUrl: string | null;
} {
  const pb: PlaybackFields = data?.playback || data || {};
  const hlsUrl = String(pb.hls_url || pb.master_playlist_url || "").trim() || null;
  const progressiveUrl =
    String(pb.progressive_url || pb.video_url || "").trim() || null;
  const subtitleUrl = String(pb.subtitle_url || "").trim() || null;
  return { hlsUrl, progressiveUrl, subtitleUrl };
}

export async function fetchMoviePlayback(slug: string, title: string): Promise<PlaybackSource> {
  const result = await apiGet<PlaybackPayload>(`/movies/${encodeURIComponent(slug)}/playback`);
  if (!result.ok) throw new Error(result.message || "دریافت پخش ناموفق بود");
  const urls = pickPlayback(result.data);
  return {
    title,
    kind: "movie",
    slug,
    hlsUrl: urls.hlsUrl,
    progressiveUrl: urls.progressiveUrl,
    subtitleUrl: urls.subtitleUrl,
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
  return {
    title,
    kind: "series",
    slug,
    season,
    episode,
    hlsUrl: urls.hlsUrl,
    progressiveUrl: urls.progressiveUrl,
    subtitleUrl: urls.subtitleUrl,
  };
}

export function sourceFromDirectUrl(
  title: string,
  url: string,
  kind: PlaybackSource["kind"] = "trailer",
): PlaybackSource {
  const isHls = /\.m3u8(\?|$)/i.test(url);
  return {
    title,
    kind,
    hlsUrl: isHls ? url : null,
    progressiveUrl: isHls ? null : url,
  };
}
