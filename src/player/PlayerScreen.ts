import { focusElement, focusFirst, invalidateFocusCache } from "../lib/focus";
import { icons } from "../ui/icons";
import { TvPlayerController } from "./controller";
import {
  applyMediaRemoteAction,
  PlayerRemoteAdapter,
  setActivePlayerRemoteAdapter,
} from "./remoteAdapter";
import type { PlaybackSource, PlayerSnapshot } from "./types";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "۰:۰۰";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  const toFa = (v: string) => v.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
  if (h > 0) return toFa(`${h}:${pad(m)}:${pad(s)}`);
  return toFa(`${m}:${pad(s)}`);
}

export type OpenPlayerOptions = {
  host: HTMLElement;
  source: PlaybackSource;
  onClose?: () => void;
};

let activeClose: (() => void) | null = null;

export function closePlayerScreen(): void {
  activeClose?.();
}

export async function openPlayerScreen(options: OpenPlayerOptions): Promise<void> {
  closePlayerScreen();

  const { host, source, onClose } = options;
  const overlay = document.createElement("div");
  overlay.className = "player-overlay modal-overlay tv-player-overlay";
  overlay.setAttribute("data-tv-player", "1");
  overlay.innerHTML = `
    <div class="tv-player" role="dialog" aria-modal="true" aria-label="پخش‌کننده">
      <video class="tv-player-video" playsinline webkit-playsinline></video>
      <div class="tv-player-shade"></div>
      <div class="tv-player-top">
        <button type="button" class="tv-player-back" data-tv-focusable data-tv-zone="player" data-tv-row="player-top" data-player-action="close">
          ${icons.back}<span>بازگشت</span>
        </button>
        <div class="tv-player-title">${esc(source.title)}</div>
        <div class="tv-player-engine muted" data-player-engine></div>
      </div>
      <div class="tv-player-center" data-player-center>
        <button type="button" class="tv-player-playgate" data-tv-focusable data-tv-zone="player" data-tv-row="player-center" data-tv-autofocus="1" data-player-action="toggle">
          ${icons.play}
        </button>
      </div>
      <div class="tv-player-hud" data-player-controls>
        <div class="tv-player-progress">
          <div class="tv-player-progress-bar" data-player-progress></div>
        </div>
        <div class="tv-player-times">
          <span data-player-current>۰:۰۰</span>
          <span data-player-duration>۰:۰۰</span>
        </div>
        <div class="tv-player-actions" data-tv-row="player-controls">
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="seek-back" title="-10ث">-۱۰</button>
          <button type="button" class="tv-player-btn is-primary" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="toggle" data-player-toggle>${icons.play}</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="seek-fwd" title="+10ث">+۱۰</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="vol-down">🔊-</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="vol-up">🔊+</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="mute">بی‌صدا</button>
        </div>
        <p class="tv-player-status" data-player-status></p>
      </div>
    </div>
  `;

  host.appendChild(overlay);

  const video = overlay.querySelector<HTMLVideoElement>(".tv-player-video")!;
  const controller = new TvPlayerController();
  controller.mount(video);
  const adapter = new PlayerRemoteAdapter(controller);
  adapter.setTitle(source.title);
  setActivePlayerRemoteAdapter(adapter);

  const progressEl = overlay.querySelector<HTMLElement>("[data-player-progress]")!;
  const currentEl = overlay.querySelector<HTMLElement>("[data-player-current]")!;
  const durationEl = overlay.querySelector<HTMLElement>("[data-player-duration]")!;
  const statusEl = overlay.querySelector<HTMLElement>("[data-player-status]")!;
  const engineEl = overlay.querySelector<HTMLElement>("[data-player-engine]")!;
  const toggleBtn = overlay.querySelector<HTMLElement>("[data-player-toggle]")!;
  const center = overlay.querySelector<HTMLElement>("[data-player-center]")!;
  const playGate = overlay.querySelector<HTMLElement>(".tv-player-playgate")!;

  let hideTimer: number | null = null;
  const showHud = () => {
    overlay.classList.add("is-hud-visible");
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (controller.getSnapshot().isPlaying) overlay.classList.remove("is-hud-visible");
    }, 4000);
  };

  const paint = (snap: PlayerSnapshot) => {
    const pct = snap.duration > 0 ? (snap.currentTime / snap.duration) * 100 : 0;
    progressEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    currentEl.textContent = formatTime(snap.currentTime);
    durationEl.textContent = formatTime(snap.duration);
    engineEl.textContent =
      snap.engine === "hls"
        ? "HLS"
        : snap.engine === "native-hls"
          ? "HLS بومی"
          : snap.engine === "progressive"
            ? "MP4"
            : "";
    toggleBtn.innerHTML = snap.isPlaying ? "❚❚" : icons.play;
    playGate.innerHTML = snap.isPlaying ? "❚❚" : icons.play;
    center.hidden = snap.isPlaying && !overlay.classList.contains("is-hud-visible");
    if (snap.isPlaying) center.hidden = true;
    else center.hidden = false;
    statusEl.textContent = snap.error || (snap.isBuffering ? "در حال بافر…" : "");
    statusEl.classList.toggle("is-error", Boolean(snap.error));
  };

  const unsub = controller.onChange(paint);

  const onMediaRemote = (event: Event) => {
    const detail = (event as CustomEvent<Record<string, unknown>>).detail || {};
    void applyMediaRemoteAction(adapter, detail);
    showHud();
  };
  window.addEventListener("cinema-remote-media", onMediaRemote);

  const close = () => {
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    window.removeEventListener("cinema-remote-media", onMediaRemote);
    overlay.removeEventListener("click", onClick);
    unsub();
    setActivePlayerRemoteAdapter(null);
    controller.destroy();
    overlay.remove();
    activeClose = null;
    invalidateFocusCache();
    onClose?.();
  };
  activeClose = close;

  const onClick = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>("[data-player-action]")?.getAttribute("data-player-action");
    if (!action) {
      showHud();
      return;
    }
    showHud();
    if (action === "close") {
      close();
      return;
    }
    if (action === "toggle") void controller.togglePlay();
    if (action === "seek-back") controller.seek(-10);
    if (action === "seek-fwd") controller.seek(10);
    if (action === "vol-up") controller.setVolume(controller.getSnapshot().volume + 0.1);
    if (action === "vol-down") controller.setVolume(controller.getSnapshot().volume - 0.1);
    if (action === "mute") controller.setMuted(!controller.getSnapshot().isMuted);
  };

  overlay.addEventListener("click", onClick);
  overlay.classList.add("is-hud-visible");
  invalidateFocusCache();
  focusFirst(overlay);

  try {
    statusEl.textContent = "در حال آماده‌سازی پخش…";
    await controller.load(source);
    showHud();
    const playBtn = overlay.querySelector<HTMLElement>('[data-player-action="toggle"]');
    if (playBtn) focusElement(playBtn);
  } catch (error) {
    statusEl.textContent = error instanceof Error ? error.message : "خطای پخش";
    statusEl.classList.add("is-error");
    const back = overlay.querySelector<HTMLElement>('[data-player-action="close"]');
    if (back) focusElement(back);
  }
}

export function isPlayerOpen(): boolean {
  return Boolean(document.querySelector("[data-tv-player]"));
}
