/**
 * Secondary dubbed-audio element kept in sync with the video clock.
 * Ported from cinema-front AudioSyncManager for TV.
 */
export class AudioSyncManager {
  private audio: HTMLAudioElement | null = null;
  private video: HTMLVideoElement | null = null;
  private syncIntervalId: number | null = null;
  private suspended = false;
  private volume = 1;
  private muted = false;

  isAttached(): boolean {
    return this.audio !== null;
  }

  getMuted(): boolean {
    return this.audio?.muted ?? this.muted;
  }

  getVolume(): number {
    return this.audio?.volume ?? this.volume;
  }

  attach(video: HTMLVideoElement, dubbedUrl: string): void {
    this.detach();
    this.video = video;
    this.audio = new Audio();
    this.audio.crossOrigin = "anonymous";
    this.audio.preload = "auto";
    this.audio.src = dubbedUrl;
    this.audio.volume = this.volume;
    this.audio.muted = this.muted;
    this.suspended = false;
    this.syncIntervalId = window.setInterval(() => this.syncTick(), 100);
  }

  detach(): void {
    if (this.syncIntervalId !== null) {
      window.clearInterval(this.syncIntervalId);
      this.syncIntervalId = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
      this.audio = null;
    }
    this.video = null;
    this.suspended = false;
  }

  suspend(): void {
    this.suspended = true;
  }

  resume(): void {
    this.suspended = false;
  }

  async syncPlayState(): Promise<boolean> {
    if (!this.audio || !this.video) return true;
    if (this.video.paused) {
      this.audio.pause();
      return true;
    }
    try {
      await this.audio.play();
      return true;
    } catch {
      return false;
    }
  }

  setPlaybackRate(rate: number): void {
    if (this.audio) this.audio.playbackRate = rate;
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = volume;
    this.muted = muted;
    if (!this.audio) return;
    this.audio.volume = volume;
    this.audio.muted = muted;
  }

  hardResync(): void {
    if (!this.audio || !this.video) return;
    try {
      this.audio.currentTime = this.video.currentTime;
    } catch {
      /* ignore seek race */
    }
    void this.syncPlayState();
  }

  private syncTick(): void {
    if (this.suspended || !this.audio || !this.video || this.video.paused) return;
    const drift = Math.abs(this.audio.currentTime - this.video.currentTime);
    if (drift > 0.35) {
      try {
        this.audio.currentTime = this.video.currentTime;
      } catch {
        /* ignore */
      }
    }
    if (this.audio.paused) void this.audio.play().catch(() => undefined);
  }
}
