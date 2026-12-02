export type AdjacentEpisode = {
  season: number;
  episode: number;
  title: string;
  hlsUrl?: string | null;
  progressiveUrl?: string | null;
};

export type AudioTrackOption = {
  id: string;
  label: string;
  language?: string;
  type: "original" | "dubbed" | "manifest";
  /** External progressive dubbed audio URL when type=dubbed */
  url?: string | null;
  index?: number;
};

export type SubtitleOption = {
  id: string;
  label: string;
  /** -1 = off */
  index: number;
  url?: string | null;
};

export type PlaybackSource = {
  title: string;
  hlsUrl?: string | null;
  progressiveUrl?: string | null;
  subtitleUrl?: string | null;
  dubbedAudioUrl?: string | null;
  audioTracks?: AudioTrackOption[];
  posterUrl?: string | null;
  startAt?: number;
  kind?: "movie" | "series" | "trailer";
  slug?: string;
  mediaId?: string;
  episodeId?: string;
  season?: number;
  episode?: number;
  nextEpisode?: AdjacentEpisode | null;
  prevEpisode?: AdjacentEpisode | null;
};

export type PlayerSnapshot = {
  isPlaying: boolean;
  isPaused: boolean;
  isBuffering: boolean;
  isEnded: boolean;
  currentTime: number;
  duration: number;
  bufferedEnd: number;
  volume: number;
  isMuted: boolean;
  playbackRate: number;
  error: string | null;
  engine: "progressive" | "hls" | "native-hls" | "none";
  levels: QualityLevel[];
  selectedQuality: number;
  audioOptions: AudioTrackOption[];
  selectedAudio: string;
  subtitleOptions: SubtitleOption[];
  selectedSubtitle: number;
  subtitleEnabled: boolean;
  hasDubbed: boolean;
  hasSubtitle: boolean;
};

export type QualityLevel = {
  id: number;
  label: string;
  height?: number;
  bitrate?: number;
};
