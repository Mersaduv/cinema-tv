import { AudioSyncManager } from "./audioSync";
import { attachSource, type AttachResult, type EngineKind } from "./engines";
import { clearProgress, resumeTimeFor, writeProgress } from "./progress";
import { resolveSubtitleTrackUrl } from "./subtitle";
import type {
  AudioTrackOption,
  PlaybackSource,
  PlayerSnapshot,
  QualityLevel,
  SubtitleOption,
} from "./types";

type Listener = (snapshot: PlayerSnapshot) => void;

function isProgressiveAudio(url: string): boolean {
  // Backend only exposes progressive dubbed audio (never HLS m3u8).
  return Boolean(url) && !/\.m3u8(\?|$)/i.test(url);
}

export class TvPlayerController {
  private video: HTMLVideoElement | null = null;
  private attach: AttachResult | null = null;
  private listeners = new Set<Listener>();
  private error: string | null = null;
  private engine: EngineKind | "none" = "none";
  private seekTimer: number | null = null;
  private progressTimer: number | null = null;
  private unbindMedia: (() => void) | null = null;
  private source: PlaybackSource | null = null;
  private dubSync = new AudioSyncManager();
  private subtitleBlobUrl: string | null = null;
  private selectedQuality = -1;
  private selectedAudio = "original";
  private selectedSubtitle = -1;
  private audioOptions: AudioTrackOption[] = [];
  private subtitleOptions: SubtitleOption[] = [];
  private playbackRate = 1;
  private usingExternalDub = false;

  mount(video: HTMLVideoElement): void {
    this.destroy();
    this.video = video;
    this.bindMedia(video);
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => this.listeners.delete(listener);
  }

  getSource(): PlaybackSource | null {
    return this.source;
  }

  async load(source: PlaybackSource): Promise<void> {
    if (!this.video) throw new Error("ویدیو آماده نیست");
    // Flush current session before swapping sources (episode next/prev).
    this.persistProgress();
    this.stopProgressLoop();
    this.error = null;
    this.attach?.destroy();
    this.attach = null;
    this.engine = "none";
    this.dubSync.detach();
    this.usingExternalDub = false;
    this.revokeSubtitleBlob();
    this.source = source;
    this.selectedQuality = -1;
    this.playbackRate = 1;
    this.buildTrackOptions(source);
    this.emit();

    try {
      this.attach = await attachSource(this.video, {
        progressiveUrl: source.progressiveUrl,
        hlsUrl: source.hlsUrl,
        onLevels: () => this.emit(),
        onEngineError: (message) => {
          this.error = message;
          this.emit();
        },
      });
      this.engine = this.attach.engine;
      if (source.posterUrl) this.video.poster = source.posterUrl;

      if (source.subtitleUrl) {
        await this.applySubtitleTrack(source.subtitleUrl, true);
      } else {
        this.clearSubtitleDom();
        this.selectedSubtitle = -1;
      }

      // Prefer dubbed when available (matches cinema-front default fa preference).
      const preferDub = this.audioOptions.some((a) => a.type === "dubbed");
      if (preferDub) {
        await this.setAudioTrack("dubbed");
      } else {
        this.selectedAudio = "original";
        if (this.video) this.video.muted = false;
      }

      const startAt = resumeTimeFor(source);
      if (startAt > 0) {
        const onMeta = () => {
          if (!this.video) return;
          const duration = this.video.duration;
          const capped =
            Number.isFinite(duration) && duration > 0
              ? Math.min(startAt, Math.max(0, duration - 1))
              : startAt;
          this.video.currentTime = capped;
          this.dubSync.hardResync();
          this.video.removeEventListener("loadedmetadata", onMeta);
          this.emit();
        };
        this.video.addEventListener("loadedmetadata", onMeta);
      }

      this.startProgressLoop();
      this.emit();
      await this.play({ silent: true });
    } catch (error) {
      this.error = error instanceof Error ? error.message : "خطای پخش";
      this.emit();
      throw error;
    }
  }

  async play(options?: { silent?: boolean }): Promise<boolean> {
    if (!this.video) return false;
    try {
      await this.video.play();
      this.dubSync.resume();
      await this.dubSync.syncPlayState();
      this.error = null;
      this.emit();
      return true;
    } catch (error) {
      if (!options?.silent) {
        this.error = error instanceof Error ? error.message : "پخش شروع نشد";
        this.emit();
      }
      return false;
    }
  }

  pause(): void {
    this.video?.pause();
    this.dubSync.suspend();
    void this.dubSync.syncPlayState();
    this.persistProgress();
    this.emit();
  }

  async togglePlay(): Promise<void> {
    if (!this.video) return;
    if (this.video.paused) await this.play();
    else this.pause();
  }

  seek(deltaSeconds: number): void {
    if (!this.video) return;
    this.seekTo(Math.max(0, (this.video.currentTime || 0) + deltaSeconds));
  }

  seekTo(seconds: number): void {
    if (!this.video || !Number.isFinite(seconds)) return;
    if (this.seekTimer !== null) window.clearTimeout(this.seekTimer);
    this.seekTimer = window.setTimeout(() => {
      if (!this.video) return;
      const duration = this.video.duration;
      const capped =
        Number.isFinite(duration) && duration > 0
          ? Math.min(Math.max(0, seconds), Math.max(0, duration - 0.25))
          : Math.max(0, seconds);
      this.video.currentTime = capped;
      this.dubSync.hardResync();
      this.emit();
    }, 40);
  }

  setVolume(volume: number): void {
    if (!this.video) return;
    this.video.volume = Math.max(0, Math.min(1, volume));
    if (this.video.volume > 0 && !this.usingExternalDub) this.video.muted = false;
    this.dubSync.setVolume(this.video.volume, this.usingExternalDub ? false : this.video.muted);
    this.emit();
  }

  setMuted(muted: boolean): void {
    if (!this.video) return;
    if (this.usingExternalDub) {
      this.video.muted = true;
      this.dubSync.setVolume(this.video.volume, muted);
    } else {
      this.video.muted = muted;
      this.dubSync.setVolume(this.video.volume, muted);
    }
    this.emit();
  }

  setPlaybackRate(rate: number): void {
    if (!this.video) return;
    this.playbackRate = rate;
    this.video.playbackRate = rate;
    this.dubSync.setPlaybackRate(rate);
    this.emit();
  }

  getLevels(): QualityLevel[] {
    return this.attach?.getLevels() || [];
  }

  setLevel(id: number): void {
    this.selectedQuality = id;
    this.attach?.setLevel(id);
    this.emit();
  }

  async setAudioTrack(id: string): Promise<void> {
    if (!this.video) return;
    const option = this.audioOptions.find((a) => a.id === id);
    if (!option) return;
    this.selectedAudio = id;

    if (option.type === "dubbed" && option.url && isProgressiveAudio(option.url)) {
      this.dubSync.attach(this.video, option.url);
      this.usingExternalDub = true;
      this.video.muted = true;
      this.dubSync.setVolume(this.video.volume, false);
      this.dubSync.hardResync();
      await this.dubSync.syncPlayState();
    } else {
      this.dubSync.detach();
      this.usingExternalDub = false;
      this.video.muted = false;
    }
    this.emit();
  }

  async setSubtitleTrack(index: number): Promise<void> {
    this.selectedSubtitle = index;
    if (!this.video) return;
    const tracks = this.video.textTracks;
    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i]!;
      track.mode = i === index ? "showing" : "hidden";
    }
    this.emit();
  }

  toggleSubtitle(): void {
    if (this.selectedSubtitle >= 0) {
      void this.setSubtitleTrack(-1);
      if (this.video) {
        const tracks = this.video.textTracks;
        for (let i = 0; i < tracks.length; i++) tracks[i]!.mode = "hidden";
      }
      this.selectedSubtitle = -1;
      this.emit();
      return;
    }
    if (this.subtitleOptions.some((s) => s.index >= 0)) {
      void this.setSubtitleTrack(0);
    }
  }

  recover(): void {
    this.attach?.recover?.();
    this.error = null;
    void this.play({ silent: true });
    this.emit();
  }

  getSnapshot(): PlayerSnapshot {
    const video = this.video;
    let bufferedEnd = 0;
    if (video && video.buffered.length > 0) {
      try {
        bufferedEnd = video.buffered.end(video.buffered.length - 1);
      } catch {
        bufferedEnd = 0;
      }
    }
    const levels = this.getLevels();
    return {
      isPlaying: Boolean(video && !video.paused && !video.ended),
      isPaused: Boolean(video?.paused),
      isBuffering: Boolean(video && video.readyState < 3 && !video.paused),
      isEnded: Boolean(video?.ended),
      currentTime: Number(video?.currentTime) || 0,
      duration: Number(video?.duration) || 0,
      bufferedEnd,
      volume: Number(video?.volume) || 0,
      isMuted: this.usingExternalDub ? this.dubSync.getMuted() : Boolean(video?.muted),
      playbackRate: this.playbackRate,
      error: this.error,
      engine: this.engine,
      levels,
      selectedQuality: this.selectedQuality,
      audioOptions: this.audioOptions,
      selectedAudio: this.selectedAudio,
      subtitleOptions: this.subtitleOptions,
      selectedSubtitle: this.selectedSubtitle,
      subtitleEnabled: this.selectedSubtitle >= 0,
      hasDubbed: this.audioOptions.some((a) => a.type === "dubbed"),
      hasSubtitle: this.subtitleOptions.some((s) => s.index >= 0),
    };
  }

  destroy(): void {
    this.persistProgress();
    this.stopProgressLoop();
    this.unbindMedia?.();
    this.unbindMedia = null;
    if (this.seekTimer !== null) window.clearTimeout(this.seekTimer);
    this.seekTimer = null;
    this.dubSync.detach();
    this.attach?.destroy();
    this.attach = null;
    this.revokeSubtitleBlob();
    this.video = null;
    this.engine = "none";
    this.source = null;
  }

  private buildTrackOptions(source: PlaybackSource): void {
    const audio: AudioTrackOption[] = [
      { id: "original", label: "زبان اصلی", type: "original", language: "und" },
    ];
    const dubbedUrl = (source.dubbedAudioUrl || "").trim();
    if (dubbedUrl && isProgressiveAudio(dubbedUrl)) {
      audio.push({
        id: "dubbed",
        label: "دوبله فارسی",
        type: "dubbed",
        language: "fa",
        url: dubbedUrl,
      });
    } else if ((source.audioTracks || []).some((t) => t.type === "dubbed")) {
      for (const track of source.audioTracks || []) {
        if (track.type === "dubbed" && track.url && isProgressiveAudio(track.url)) {
          audio.push({
            id: "dubbed",
            label: track.label || "دوبله فارسی",
            type: "dubbed",
            language: track.language || "fa",
            url: track.url,
          });
          break;
        }
      }
    }
    this.audioOptions = audio;

    const subs: SubtitleOption[] = [{ id: "off", label: "خاموش", index: -1 }];
    if (source.subtitleUrl) {
      subs.push({ id: "sub-0", label: "فارسی", index: 0, url: source.subtitleUrl });
    }
    this.subtitleOptions = subs;
    this.selectedSubtitle = source.subtitleUrl ? 0 : -1;
  }

  private async applySubtitleTrack(url: string, showing: boolean): Promise<void> {
    if (!this.video) return;
    this.clearSubtitleDom();
    this.revokeSubtitleBlob();
    const resolved = await resolveSubtitleTrackUrl(url);
    if (!resolved || !this.video) return;
    if (resolved.startsWith("blob:")) this.subtitleBlobUrl = resolved;
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = "فارسی";
    track.srclang = "fa";
    track.src = resolved;
    track.default = showing;
    this.video.appendChild(track);
    const applyMode = () => {
      if (!this.video) return;
      const list = this.video.textTracks;
      for (let i = 0; i < list.length; i++) {
        list[i]!.mode = showing && i === 0 ? "showing" : "hidden";
      }
    };
    track.addEventListener("load", applyMode);
    window.setTimeout(applyMode, 250);
    this.selectedSubtitle = showing ? 0 : -1;
  }

  private clearSubtitleDom(): void {
    if (!this.video) return;
    Array.from(this.video.querySelectorAll("track")).forEach((t) => t.remove());
  }

  private revokeSubtitleBlob(): void {
    if (this.subtitleBlobUrl) {
      URL.revokeObjectURL(this.subtitleBlobUrl);
      this.subtitleBlobUrl = null;
    }
  }

  private persistProgress(): void {
    if (!this.source || !this.video) return;
    if (this.source.kind === "trailer") return;
    const current = this.video.currentTime || 0;
    const duration = this.video.duration || 0;
    if (duration > 0 && current / duration >= 0.9) {
      clearProgress(this.source);
      return;
    }
    writeProgress(this.source, current, duration);
  }

  private startProgressLoop(): void {
    this.stopProgressLoop();
    // Persist every ~3s while playing so history appears after a few seconds.
    this.progressTimer = window.setInterval(() => {
      if (!this.video || this.video.paused) return;
      this.persistProgress();
    }, 3000);
  }

  private stopProgressLoop(): void {
    if (this.progressTimer !== null) {
      window.clearInterval(this.progressTimer);
      this.progressTimer = null;
    }
  }

  private bindMedia(video: HTMLVideoElement): void {
    const onAny = () => this.emit();
    const onError = () => {
      const mediaError = video.error;
      this.error =
        mediaError?.message ||
        (mediaError?.code ? `خطای رسانه (${mediaError.code})` : "خطای پخش ویدیو");
      this.emit();
    };
    const onPause = () => {
      this.persistProgress();
      this.emit();
    };
    const onEnded = () => {
      this.persistProgress();
      this.dubSync.suspend();
      void this.dubSync.syncPlayState();
      this.emit();
    };
    const onSeeked = () => this.dubSync.hardResync();
    const events: Array<keyof HTMLMediaElementEventMap> = [
      "play",
      "timeupdate",
      "durationchange",
      "volumechange",
      "waiting",
      "playing",
      "progress",
      "ratechange",
    ];
    for (const name of events) video.addEventListener(name, onAny);
    video.addEventListener("pause", onPause);
    video.addEventListener("error", onError);
    video.addEventListener("ended", onEnded);
    video.addEventListener("seeked", onSeeked);
    this.unbindMedia = () => {
      for (const name of events) video.removeEventListener(name, onAny);
      video.removeEventListener("pause", onPause);
      video.removeEventListener("error", onError);
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("seeked", onSeeked);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }
}
