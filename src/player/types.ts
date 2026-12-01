export type PlaybackSource = {
  title: string;
  hlsUrl?: string | null;
  progressiveUrl?: string | null;
  subtitleUrl?: string | null;
  posterUrl?: string | null;
  startAt?: number;
  kind?: "movie" | "series" | "trailer";
  slug?: string;
  season?: number;
  episode?: number;
};

export type PlayerSnapshot = {
  isPlaying: boolean;
  isPaused: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  error: string | null;
  engine: "progressive" | "hls" | "native-hls" | "none";
};

export type QualityLevel = {
  id: number;
  label: string;
  height?: number;
};
