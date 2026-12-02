import {
  focusElement,
  focusFirst,
  invalidateFocusCache,
  isActivateKey,
  isBackKey,
} from "../lib/focus";
import { icons } from "../ui/icons";
import { TvPlayerController } from "./controller";
import { fetchSeriesEpisodePlayback } from "./playbackApi";
import { PlayerRemoteAdapter, setActivePlayerRemoteAdapter } from "./remoteAdapter";
import type { PlaybackSource, PlayerSnapshot } from "./types";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toFa(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "۰:۰۰";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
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

type MenuKind = "quality" | "audio" | "subtitle" | "speed" | null;

export async function openPlayerScreen(options: OpenPlayerOptions): Promise<void> {
  closePlayerScreen();

  const { host, source: initialSource, onClose } = options;
  let source = initialSource;
  const overlay = document.createElement("div");
  overlay.className = "player-overlay modal-overlay tv-player-overlay";
  overlay.setAttribute("data-tv-player", "1");
  overlay.innerHTML = `
    <div class="tv-player" role="dialog" aria-modal="true" aria-label="پخش‌کننده">
      <video class="tv-player-video" playsinline webkit-playsinline crossorigin="anonymous"></video>
      <div class="tv-player-shade"></div>
      <div class="tv-player-top">
        <button type="button" class="tv-player-back" data-tv-focusable data-tv-zone="player" data-tv-row="player-top" data-player-action="close">
          ${icons.back}<span>بازگشت</span>
        </button>
        <div class="tv-player-title" data-player-title>${esc(source.title)}</div>
        <div class="tv-player-engine muted" data-player-engine></div>
      </div>
      <div class="tv-player-center" data-player-center>
        <button type="button" class="tv-player-playgate" data-tv-focusable data-tv-zone="player" data-tv-row="player-center" data-tv-autofocus="1" data-player-action="toggle">
          ${icons.play}
        </button>
      </div>
      <div class="tv-player-next" data-player-next hidden>
        <p data-player-next-label></p>
        <div class="tv-player-next-actions">
          <button type="button" class="tv-player-btn is-primary" data-tv-focusable data-tv-zone="player" data-tv-row="player-next" data-player-action="next-now">پخش اکنون</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-next" data-player-action="next-cancel">انصراف</button>
        </div>
      </div>
      <div class="tv-player-menu" data-player-menu hidden></div>
      <div class="tv-player-hud" data-player-controls>
        <button type="button" class="tv-player-seekbar" data-tv-focusable data-tv-zone="player" data-tv-row="player-seek" data-player-action="seekbar" aria-label="زمان‌نما">
          <span class="tv-player-seekbar-track">
            <span class="tv-player-seekbar-buffer" data-player-buffer></span>
            <span class="tv-player-seekbar-progress" data-player-progress></span>
          </span>
        </button>
        <div class="tv-player-times">
          <span data-player-current>۰:۰۰</span>
          <span data-player-duration>۰:۰۰</span>
        </div>
        <div class="tv-player-actions" data-tv-row="player-controls">
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="seek-back" title="-10ث">-۱۰</button>
          <button type="button" class="tv-player-btn is-primary" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="toggle" data-player-toggle>${icons.play}</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="seek-fwd" title="+10ث">+۱۰</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="vol-down">صدا-</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="vol-up">صدا+</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="mute" data-player-mute>بی‌صدا</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="menu-quality" data-player-quality hidden>کیفیت</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="menu-audio" data-player-audio hidden>صدا</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="menu-subtitle" data-player-subtitle hidden>زیرنویس</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="menu-speed">سرعت</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="prev-ep" data-player-prev hidden>قسمت قبل</button>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="next-ep" data-player-next-ep hidden>قسمت بعد</button>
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
  const bufferEl = overlay.querySelector<HTMLElement>("[data-player-buffer]")!;
  const currentEl = overlay.querySelector<HTMLElement>("[data-player-current]")!;
  const durationEl = overlay.querySelector<HTMLElement>("[data-player-duration]")!;
  const statusEl = overlay.querySelector<HTMLElement>("[data-player-status]")!;
  const engineEl = overlay.querySelector<HTMLElement>("[data-player-engine]")!;
  const titleEl = overlay.querySelector<HTMLElement>("[data-player-title]")!;
  const toggleBtn = overlay.querySelector<HTMLElement>("[data-player-toggle]")!;
  const muteBtn = overlay.querySelector<HTMLElement>("[data-player-mute]")!;
  const center = overlay.querySelector<HTMLElement>("[data-player-center]")!;
  const playGate = overlay.querySelector<HTMLElement>(".tv-player-playgate")!;
  const menuEl = overlay.querySelector<HTMLElement>("[data-player-menu]")!;
  const nextEl = overlay.querySelector<HTMLElement>("[data-player-next]")!;
  const nextLabel = overlay.querySelector<HTMLElement>("[data-player-next-label]")!;
  const qualityBtn = overlay.querySelector<HTMLElement>("[data-player-quality]")!;
  const audioBtn = overlay.querySelector<HTMLElement>("[data-player-audio]")!;
  const subtitleBtn = overlay.querySelector<HTMLElement>("[data-player-subtitle]")!;
  const prevBtn = overlay.querySelector<HTMLElement>("[data-player-prev]")!;
  const nextEpBtn = overlay.querySelector<HTMLElement>("[data-player-next-ep]")!;

  let hideTimer: number | null = null;
  let openMenu: MenuKind = null;
  let nextTimer: number | null = null;
  let nextCountdown = 10;
  let endedHandled = false;

  const showHud = (persist = false) => {
    overlay.classList.add("is-hud-visible");
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    if (persist || openMenu || !nextEl.hidden) return;
    hideTimer = window.setTimeout(() => {
      if (controller.getSnapshot().isPlaying && !openMenu && nextEl.hidden) {
        overlay.classList.remove("is-hud-visible");
      }
    }, 5000);
  };

  const closeMenu = () => {
    openMenu = null;
    menuEl.hidden = true;
    menuEl.innerHTML = "";
    invalidateFocusCache();
  };

  const renderMenu = (kind: MenuKind, snap: PlayerSnapshot) => {
    if (!kind) {
      closeMenu();
      return;
    }
    openMenu = kind;
    let title = "";
    let optionsHtml = "";
    if (kind === "quality") {
      title = "کیفیت";
      const levels = [{ id: -1, label: "خودکار" }, ...snap.levels];
      optionsHtml = levels
        .map(
          (level) => `
          <button type="button" class="tv-player-menu-item${snap.selectedQuality === level.id ? " is-active" : ""}"
            data-tv-focusable data-tv-zone="player" data-tv-row="player-menu"
            data-player-action="pick-quality" data-value="${level.id}">${esc(level.label)}</button>`,
        )
        .join("");
    } else if (kind === "audio") {
      title = "صدا";
      optionsHtml = snap.audioOptions
        .map(
          (opt) => `
          <button type="button" class="tv-player-menu-item${snap.selectedAudio === opt.id ? " is-active" : ""}"
            data-tv-focusable data-tv-zone="player" data-tv-row="player-menu"
            data-player-action="pick-audio" data-value="${esc(opt.id)}">${esc(opt.label)}</button>`,
        )
        .join("");
    } else if (kind === "subtitle") {
      title = "زیرنویس";
      optionsHtml = snap.subtitleOptions
        .map(
          (opt) => `
          <button type="button" class="tv-player-menu-item${snap.selectedSubtitle === opt.index ? " is-active" : ""}"
            data-tv-focusable data-tv-zone="player" data-tv-row="player-menu"
            data-player-action="pick-subtitle" data-value="${opt.index}">${esc(opt.label)}</button>`,
        )
        .join("");
    } else if (kind === "speed") {
      title = "سرعت پخش";
      const rates = [0.5, 0.75, 1, 1.25, 1.5, 2];
      optionsHtml = rates
        .map(
          (rate) => `
          <button type="button" class="tv-player-menu-item${snap.playbackRate === rate ? " is-active" : ""}"
            data-tv-focusable data-tv-zone="player" data-tv-row="player-menu"
            data-player-action="pick-speed" data-value="${rate}">${toFa(String(rate))}×</button>`,
        )
        .join("");
    }
    menuEl.innerHTML = `
      <div class="tv-player-menu-card">
        <div class="tv-player-menu-head">
          <strong>${esc(title)}</strong>
          <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-menu" data-player-action="menu-close">بستن</button>
        </div>
        <div class="tv-player-menu-list">${optionsHtml}</div>
      </div>
    `;
    menuEl.hidden = false;
    showHud(true);
    invalidateFocusCache();
    const first = menuEl.querySelector<HTMLElement>(".tv-player-menu-item.is-active, .tv-player-menu-item");
    if (first) focusElement(first);
  };

  const updateNavButtons = () => {
    prevBtn.hidden = !source.prevEpisode;
    nextEpBtn.hidden = !source.nextEpisode;
  };

  const cancelNextEpisode = () => {
    if (nextTimer !== null) window.clearInterval(nextTimer);
    nextTimer = null;
    nextEl.hidden = true;
    endedHandled = false;
    showHud();
  };

  const playAdjacent = async (which: "next" | "prev") => {
    const adj = which === "next" ? source.nextEpisode : source.prevEpisode;
    if (!adj || !source.slug) return;
    cancelNextEpisode();
    closeMenu();
    statusEl.textContent = "در حال بارگذاری قسمت…";
    statusEl.classList.remove("is-error");
    try {
      const nextSource = await fetchSeriesEpisodePlayback(
        source.slug,
        `${source.title.split("—")[0]?.trim() || source.title} — ${adj.title}`,
        adj.season,
        adj.episode,
      );
      if (!nextSource.hlsUrl && !nextSource.progressiveUrl) {
        if (adj.hlsUrl || adj.progressiveUrl) {
          nextSource.hlsUrl = adj.hlsUrl;
          nextSource.progressiveUrl = adj.progressiveUrl;
        } else {
          throw new Error("منبع قسمت در دسترس نیست");
        }
      }
      source = nextSource;
      adapter.setTitle(source.title);
      titleEl.textContent = source.title;
      updateNavButtons();
      endedHandled = false;
      await controller.load(source);
      showHud();
      focusElement(toggleBtn);
    } catch (error) {
      statusEl.textContent = error instanceof Error ? error.message : "خطای بارگذاری قسمت";
      statusEl.classList.add("is-error");
    }
  };

  const startNextCountdown = () => {
    if (!source.nextEpisode) return;
    endedHandled = true;
    nextCountdown = 10;
    nextEl.hidden = false;
    nextLabel.textContent = `قسمت بعد در ${toFa(String(nextCountdown))} ثانیه: ${source.nextEpisode.title}`;
    showHud(true);
    invalidateFocusCache();
    const nowBtn = nextEl.querySelector<HTMLElement>('[data-player-action="next-now"]');
    if (nowBtn) focusElement(nowBtn);
    if (nextTimer !== null) window.clearInterval(nextTimer);
    nextTimer = window.setInterval(() => {
      nextCountdown -= 1;
      if (nextCountdown <= 0) {
        void playAdjacent("next");
        return;
      }
      nextLabel.textContent = `قسمت بعد در ${toFa(String(nextCountdown))} ثانیه: ${source.nextEpisode?.title || ""}`;
    }, 1000);
  };

  const paint = (snap: PlayerSnapshot) => {
    const pct = snap.duration > 0 ? (snap.currentTime / snap.duration) * 100 : 0;
    const buf = snap.duration > 0 ? (snap.bufferedEnd / snap.duration) * 100 : 0;
    progressEl.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    bufferEl.style.width = `${Math.max(0, Math.min(100, buf))}%`;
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
    muteBtn.textContent = snap.isMuted ? "باصدا" : "بی‌صدا";
    center.hidden = snap.isPlaying;
    qualityBtn.hidden = snap.levels.length === 0;
    audioBtn.hidden = snap.audioOptions.length < 2;
    subtitleBtn.hidden = !snap.hasSubtitle;
    subtitleBtn.classList.toggle("is-active", snap.subtitleEnabled);
    statusEl.textContent = snap.error || (snap.isBuffering ? "در حال بافر…" : "");
    statusEl.classList.toggle("is-error", Boolean(snap.error));

    if (snap.isEnded && source.nextEpisode && !endedHandled) {
      startNextCountdown();
    }

    // Prompt next-episode button near the end (cinema-front: >80%).
    if (
      snap.isPlaying &&
      snap.duration > 0 &&
      snap.currentTime / snap.duration > 0.8 &&
      source.nextEpisode
    ) {
      nextEpBtn.classList.add("is-accent");
    } else {
      nextEpBtn.classList.remove("is-accent");
    }
  };

  const unsub = controller.onChange(paint);
  updateNavButtons();

  const close = () => {
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    if (nextTimer !== null) window.clearInterval(nextTimer);
    window.removeEventListener("keydown", onKeyDown, true);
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
    const btn = target?.closest<HTMLElement>("[data-player-action]");
    const action = btn?.getAttribute("data-player-action");
    if (!action) {
      showHud();
      return;
    }
    showHud();
    const value = btn?.getAttribute("data-value") || "";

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
    if (action === "menu-quality") renderMenu(openMenu === "quality" ? null : "quality", controller.getSnapshot());
    if (action === "menu-audio") renderMenu(openMenu === "audio" ? null : "audio", controller.getSnapshot());
    if (action === "menu-subtitle") renderMenu(openMenu === "subtitle" ? null : "subtitle", controller.getSnapshot());
    if (action === "menu-speed") renderMenu(openMenu === "speed" ? null : "speed", controller.getSnapshot());
    if (action === "menu-close") {
      closeMenu();
      showHud();
    }
    if (action === "pick-quality") {
      controller.setLevel(Number(value));
      closeMenu();
    }
    if (action === "pick-audio") {
      void controller.setAudioTrack(value).then(() => closeMenu());
    }
    if (action === "pick-subtitle") {
      void controller.setSubtitleTrack(Number(value)).then(() => closeMenu());
    }
    if (action === "pick-speed") {
      controller.setPlaybackRate(Number(value));
      closeMenu();
    }
    if (action === "next-ep") void playAdjacent("next");
    if (action === "prev-ep") void playAdjacent("prev");
    if (action === "next-now") void playAdjacent("next");
    if (action === "next-cancel") cancelNextEpisode();
    if (action === "seekbar") {
      const bar = btn?.querySelector(".tv-player-seekbar-track") || btn;
      if (bar) {
        const rect = bar.getBoundingClientRect();
        const ratio = Math.max(
          0,
          Math.min(1, ((event as MouseEvent).clientX - rect.left) / Math.max(1, rect.width)),
        );
        // RTL: measure from right
        const rtl = getComputedStyle(overlay).direction === "rtl";
        const t = rtl ? 1 - ratio : ratio;
        const duration = controller.getSnapshot().duration;
        if (duration > 0) controller.seekTo(t * duration);
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!overlay.isConnected) return;
    if (isBackKey(event)) {
      if (openMenu) {
        event.preventDefault();
        event.stopPropagation();
        closeMenu();
        showHud();
        return;
      }
      if (!nextEl.hidden) {
        event.preventDefault();
        event.stopPropagation();
        cancelNextEpisode();
        return;
      }
      // let app.ts close player via closePlayerScreen
      return;
    }

    const hudHidden = !overlay.classList.contains("is-hud-visible");
    const key = event.key;

    if (hudHidden && (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown")) {
      event.preventDefault();
      event.stopPropagation();
      showHud();
      if (key === "ArrowLeft") controller.seek(-10);
      if (key === "ArrowRight") controller.seek(10);
      if (key === "ArrowUp") controller.setVolume(controller.getSnapshot().volume + 0.1);
      if (key === "ArrowDown") controller.setVolume(controller.getSnapshot().volume - 0.1);
      return;
    }

    if (hudHidden && isActivateKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      showHud();
      void controller.togglePlay();
      return;
    }

    if (key === " " || key === "k" || key === "K" || key === "MediaPlayPause") {
      event.preventDefault();
      event.stopPropagation();
      showHud();
      void controller.togglePlay();
      return;
    }
    if (key === "m" || key === "M") {
      event.preventDefault();
      showHud();
      controller.setMuted(!controller.getSnapshot().isMuted);
      return;
    }
    if (key === "c" || key === "C") {
      event.preventDefault();
      showHud();
      controller.toggleSubtitle();
      return;
    }
    if (key === "ArrowLeft" && event.shiftKey) {
      event.preventDefault();
      controller.seek(-10);
      showHud();
      return;
    }
    if (key === "ArrowRight" && event.shiftKey) {
      event.preventDefault();
      controller.seek(10);
      showHud();
      return;
    }

    showHud();
  };

  window.addEventListener("keydown", onKeyDown, true);
  overlay.addEventListener("click", onClick);
  overlay.classList.add("is-hud-visible");
  invalidateFocusCache();
  focusFirst(overlay);

  try {
    statusEl.textContent = "در حال آماده‌سازی پخش…";
    await controller.load(source);
    source = controller.getSource() || source;
    updateNavButtons();
    showHud();
    if (toggleBtn) focusElement(toggleBtn);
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
