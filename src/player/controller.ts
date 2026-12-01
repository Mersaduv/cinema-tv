import { attachSource, type AttachResult, type EngineKind } from "./engines";
import type { PlaybackSource, PlayerSnapshot, QualityLevel } from "./types";

type Listener = (snapshot: PlayerSnapshot) => void;

export class TvPlayerController {
  private video: HTMLVideoElement | null = null;
  private attach: AttachResult | null = null;
  private listeners = new Set<Listener>();
  private error: string | null = null;
  private engine: EngineKind | "none" = "none";
  private seekTimer: number | null = null;
  private unbindMedia: (() => void) | null = null;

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

  async load(source: PlaybackSource): Promise<void> {
    if (!this.video) throw new Error("ویدیو آماده نیست");
    this.error = null;
    this.attach?.destroy();
    this.attach = null;
    this.engine = "none";
    this.emit();

    try {
      this.attach = await attachSource(this.video, {
        progressiveUrl: source.progressiveUrl,
        hlsUrl: source.hlsUrl,
      });
      this.engine = this.attach.engine;
      if (source.posterUrl) this.video.poster = source.posterUrl;
      if (source.subtitleUrl) this.applySubtitleTrack(source.subtitleUrl);
      const startAt = source.startAt && source.startAt > 5 ? source.startAt : 0;
      if (startAt > 0) {
        const onMeta = () => {
          if (!this.video) return;
          this.video.currentTime = Math.min(startAt, (this.video.duration || startAt) - 1);
          this.video.removeEventListener("loadedmetadata", onMeta);
        };
        this.video.addEventListener("loadedmetadata", onMeta);
      }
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
    this.emit();
  }

  async togglePlay(): Promise<void> {
    if (!this.video) return;
    if (this.video.paused) await this.play();
    else this.pause();
  }

  seek(deltaSeconds: number): void {
    if (!this.video) return;
    const next = Math.max(0, (this.video.currentTime || 0) + deltaSeconds);
    this.seekTo(next);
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
      this.emit();
    }, 40);
  }

  setVolume(volume: number): void {
    if (!this.video) return;
    this.video.volume = Math.max(0, Math.min(1, volume));
    if (this.video.volume > 0) this.video.muted = false;
    this.emit();
  }

  setMuted(muted: boolean): void {
    if (!this.video) return;
    this.video.muted = muted;
    this.emit();
  }

  getLevels(): QualityLevel[] {
    return this.attach?.getLevels() || [];
  }

  setLevel(id: number): void {
    this.attach?.setLevel(id);
    this.emit();
  }

  getSnapshot(): PlayerSnapshot {
    const video = this.video;
    return {
      isPlaying: Boolean(video && !video.paused && !video.ended),
      isPaused: Boolean(video?.paused),
      isBuffering: Boolean(video && video.readyState < 3 && !video.paused),
      currentTime: Number(video?.currentTime) || 0,
      duration: Number(video?.duration) || 0,
      volume: Number(video?.volume) || 0,
      isMuted: Boolean(video?.muted),
      error: this.error,
      engine: this.engine,
    };
  }

  destroy(): void {
    this.unbindMedia?.();
    this.unbindMedia = null;
    if (this.seekTimer !== null) window.clearTimeout(this.seekTimer);
    this.seekTimer = null;
    this.attach?.destroy();
    this.attach = null;
    this.video = null;
    this.engine = "none";
  }

  private applySubtitleTrack(url: string): void {
    if (!this.video) return;
    Array.from(this.video.querySelectorAll("track")).forEach((t) => t.remove());
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = "زیرنویس";
    track.srclang = "fa";
    track.src = url;
    track.default = true;
    this.video.appendChild(track);
  }

  private bindMedia(video: HTMLVideoElement): void {
    const onAny = () => this.emit();
    const events = [
      "play",
      "pause",
      "timeupdate",
      "durationchange",
      "volumechange",
      "waiting",
      "playing",
      "ended",
      "error",
    ] as const;
    for (const name of events) video.addEventListener(name, onAny);
    this.unbindMedia = () => {
      for (const name of events) video.removeEventListener(name, onAny);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((listener) => listener(snap));
  }
}
