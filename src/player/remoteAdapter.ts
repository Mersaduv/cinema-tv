import type { TvPlayerController } from "./controller";

export type RemotePlayerState = {
  screen: "player";
  canPlay: boolean;
  playing: boolean;
  title: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
};

export type MediaCommandResult =
  | { ok: true }
  | { ok: false; code: "PLAYER_UNAVAILABLE" | "UNSUPPORTED_ACTION" | "INVALID_PAYLOAD" };

export class PlayerRemoteAdapter {
  private title: string | null = null;

  constructor(private controller: TvPlayerController | null) {}

  setController(controller: TvPlayerController | null): void {
    this.controller = controller;
  }

  setTitle(title: string | null): void {
    this.title = title;
  }

  async play(): Promise<MediaCommandResult> {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    const started = await this.controller.play({ silent: true });
    return started ? { ok: true } : { ok: false, code: "PLAYER_UNAVAILABLE" };
  }

  pause(): MediaCommandResult {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    this.controller.pause();
    return { ok: true };
  }

  async toggle(): Promise<MediaCommandResult> {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    await this.controller.togglePlay();
    return { ok: true };
  }

  seekTo(seconds: number): MediaCommandResult {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    if (!Number.isFinite(seconds) || seconds < 0) return { ok: false, code: "INVALID_PAYLOAD" };
    this.controller.seekTo(seconds);
    return { ok: true };
  }

  seekBy(seconds: number): MediaCommandResult {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    if (!Number.isFinite(seconds)) return { ok: false, code: "INVALID_PAYLOAD" };
    this.controller.seek(seconds);
    return { ok: true };
  }

  setVolume(volume: number): MediaCommandResult {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    if (!Number.isFinite(volume)) return { ok: false, code: "INVALID_PAYLOAD" };
    this.controller.setVolume(Math.max(0, Math.min(1, volume)));
    return { ok: true };
  }

  volumeUp(step = 0.1): MediaCommandResult {
    return this.setVolume(Math.min(1, this.getState().volume + step));
  }

  volumeDown(step = 0.1): MediaCommandResult {
    return this.setVolume(Math.max(0, this.getState().volume - step));
  }

  mute(): MediaCommandResult {
    if (!this.controller) return { ok: false, code: "PLAYER_UNAVAILABLE" };
    const snap = this.controller.getSnapshot();
    this.controller.setMuted(!snap.isMuted);
    return { ok: true };
  }

  getState(): RemotePlayerState {
    if (!this.controller) {
      return {
        screen: "player",
        canPlay: false,
        playing: false,
        title: this.title,
        currentTime: 0,
        duration: 0,
        volume: 1,
        muted: false,
      };
    }
    const snapshot = this.controller.getSnapshot();
    return {
      screen: "player",
      canPlay: true,
      playing: snapshot.isPlaying,
      title: this.title,
      currentTime: snapshot.currentTime,
      duration: snapshot.duration,
      volume: snapshot.volume,
      muted: snapshot.isMuted,
    };
  }
}

let activeAdapter: PlayerRemoteAdapter | null = null;

export function setActivePlayerRemoteAdapter(adapter: PlayerRemoteAdapter | null): void {
  activeAdapter = adapter;
}

export function getActivePlayerRemoteAdapter(): PlayerRemoteAdapter | null {
  return activeAdapter;
}

export function applyMediaRemoteAction(
  adapter: PlayerRemoteAdapter | null,
  payload: Record<string, unknown>,
): Promise<MediaCommandResult> | MediaCommandResult {
  if (!adapter) return { ok: false, code: "PLAYER_UNAVAILABLE" };
  const action = String(payload.action || "");
  switch (action) {
    case "play":
      return adapter.play();
    case "pause":
      return adapter.pause();
    case "toggle":
    case "ping":
      return action === "ping" ? { ok: true } : adapter.toggle();
    case "seek":
      return adapter.seekTo(Number(payload.seconds));
    case "seek_forward":
      return adapter.seekBy(Number(payload.seconds ?? 10));
    case "seek_backward":
      return adapter.seekBy(-Math.abs(Number(payload.seconds ?? 10)));
    case "volume_up":
      return adapter.volumeUp(Number(payload.step ?? 0.1));
    case "volume_down":
      return adapter.volumeDown(Number(payload.step ?? 0.1));
    case "mute":
      return adapter.mute();
    default:
      return { ok: false, code: "UNSUPPORTED_ACTION" };
  }
}
