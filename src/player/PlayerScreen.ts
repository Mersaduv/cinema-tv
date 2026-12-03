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

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (h > 0) return `${pad(h)}:${pad(m)}:${pad(s)}`;
  return `${pad(m)}:${pad(s)}`;
}

function qualitySummary(snap: PlayerSnapshot): string {
  if (snap.selectedQuality < 0) {
    const hint =
      snap.levels.find((l) => l.height && l.height >= 1080)?.label ||
      snap.levels.find((l) => l.height && l.height >= 720)?.label ||
      snap.levels[0]?.label;
    return hint ? `(${hint}) خودکار` : "خودکار";
  }
  return snap.levels.find((l) => l.id === snap.selectedQuality)?.label || "کیفیت";
}

function audioSummary(snap: PlayerSnapshot): string {
  return snap.audioOptions.find((a) => a.id === snap.selectedAudio)?.label || "زبان اصلی";
}

function subtitleSummary(snap: PlayerSnapshot): string {
  if (!snap.subtitleEnabled || snap.selectedSubtitle < 0) return "خاموش";
  return snap.subtitleOptions.find((s) => s.index === snap.selectedSubtitle)?.label || "روشن";
}

function speedSummary(snap: PlayerSnapshot): string {
  const rate = snap.playbackRate === 1 ? "1" : String(snap.playbackRate);
  return `${rate}x`;
}

export type OpenPlayerOptions = {
  host: HTMLElement;
  source: PlaybackSource;
  onClose?: () => void;
};

let activeClose: (() => void) | null = null;

export function closePlayerScreen(): void {
  activeClose?.();
  // Also dismiss YouTube trailer overlay if open (avoids circular import).
  const ytClose = document.querySelector<HTMLElement>(
    '[data-tv-youtube-trailer] [data-youtube-action="close"]',
  );
  ytClose?.click();
}

type SettingsView = "root" | "quality" | "audio" | "subtitle" | "speed";

const SPEED_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

export async function openPlayerScreen(options: OpenPlayerOptions): Promise<void> {
  closePlayerScreen();

  const { host, source: initialSource, onClose } = options;
  let source = initialSource;
  const overlay = document.createElement("div");
  overlay.className = "player-overlay modal-overlay tv-player-overlay";
  overlay.setAttribute("data-tv-player", "1");
  overlay.innerHTML = `
    <div class="tv-player" dir="ltr" role="dialog" aria-modal="true" aria-label="پخش‌کننده">
      <video class="tv-player-video" playsinline webkit-playsinline crossorigin="anonymous"></video>
      <div class="tv-player-shade"></div>
      <div class="tv-player-loading" data-player-loading hidden>
        <div class="tv-player-spinner" aria-hidden="true"></div>
        <p>در حال آماده‌سازی پخش…</p>
      </div>
      <div class="tv-player-seek-flash" data-player-seek-flash hidden></div>

      <div class="tv-player-chrome">
        <div class="tv-player-top">
          <div class="tv-player-top-start">
            <button type="button" class="tv-player-back is-icon-only" data-tv-focusable data-tv-zone="player" data-tv-row="player-top" data-player-action="close" aria-label="بازگشت">
              <span class="tv-player-back-icon" aria-hidden="true">${icons.back}</span>
            </button>
            <div class="tv-player-title" data-player-title dir="auto">${esc(source.title)}</div>
          </div>
        </div>

        <div class="tv-player-center" data-player-center>
          <button type="button" class="tv-player-playgate" data-tv-focusable data-tv-zone="player" data-tv-row="player-center" data-tv-autofocus="1" data-player-action="toggle">
            ${icons.play}
          </button>
        </div>

        <div class="tv-player-next" data-player-next hidden>
          <p data-player-next-label dir="auto"></p>
          <div class="tv-player-next-actions">
            <button type="button" class="tv-player-btn is-primary" data-tv-focusable data-tv-zone="player" data-tv-row="player-next" data-player-action="next-now">پخش اکنون</button>
            <button type="button" class="tv-player-btn" data-tv-focusable data-tv-zone="player" data-tv-row="player-next" data-player-action="next-cancel">انصراف</button>
          </div>
        </div>

        <div class="tv-player-settings" data-player-settings hidden></div>

        <div class="tv-player-hud" data-player-controls>
          <button type="button" class="tv-player-seekbar" data-tv-focusable data-tv-zone="player" data-tv-row="player-seek" data-player-action="seekbar" aria-label="زمان‌نما">
            <span class="tv-player-seekbar-track">
              <span class="tv-player-seekbar-buffer" data-player-buffer></span>
              <span class="tv-player-seekbar-progress" data-player-progress></span>
              <span class="tv-player-seekbar-thumb" data-player-thumb></span>
            </span>
          </button>

          <div class="tv-player-bar">
            <div class="tv-player-bar-start">
              <button type="button" class="tv-player-iconbtn is-play" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="toggle" data-player-toggle aria-label="پخش/توقف">${icons.pause}</button>
              <button type="button" class="tv-player-iconbtn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="mute" data-player-mute aria-label="بی‌صدا">${icons.volume}</button>
              <div class="tv-player-time" dir="ltr"><span data-player-current>00:00</span><span class="tv-player-time-sep"> / </span><span data-player-duration>00:00</span></div>
            </div>

            <div class="tv-player-bar-end">
              <button type="button" class="tv-player-textbtn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="prev-ep" data-player-prev hidden>قبلی</button>
              <button type="button" class="tv-player-textbtn is-accent" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="next-ep" data-player-next-ep hidden>قسمت بعد</button>
              <button type="button" class="tv-player-iconbtn is-settings" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="settings" data-player-settings-btn aria-label="تنظیمات">${icons.sliders}</button>
              <button type="button" class="tv-player-iconbtn" data-tv-focusable data-tv-zone="player" data-tv-row="player-controls" data-player-action="fullscreen" data-player-fullscreen aria-label="تمام‌صفحه">${icons.fullscreen}</button>
            </div>
          </div>

          <img class="tv-player-brand" src="/cinema_logo.png" alt="" width="72" height="28" decoding="async" />
          <p class="tv-player-status" data-player-status></p>
        </div>
      </div>
    </div>
  `;

  host.appendChild(overlay);

  const video = overlay.querySelector<HTMLVideoElement>(".tv-player-video")!;
  const playerRoot = overlay.querySelector<HTMLElement>(".tv-player")!;
  const controller = new TvPlayerController();
  controller.mount(video);
  const adapter = new PlayerRemoteAdapter(controller);
  adapter.setTitle(source.title);
  setActivePlayerRemoteAdapter(adapter);

  const progressEl = overlay.querySelector<HTMLElement>("[data-player-progress]")!;
  const bufferEl = overlay.querySelector<HTMLElement>("[data-player-buffer]")!;
  const thumbEl = overlay.querySelector<HTMLElement>("[data-player-thumb]")!;
  const currentEl = overlay.querySelector<HTMLElement>("[data-player-current]")!;
  const durationEl = overlay.querySelector<HTMLElement>("[data-player-duration]")!;
  const statusEl = overlay.querySelector<HTMLElement>("[data-player-status]")!;
  const titleEl = overlay.querySelector<HTMLElement>("[data-player-title]")!;
  const toggleBtn = overlay.querySelector<HTMLElement>("[data-player-toggle]")!;
  const muteBtn = overlay.querySelector<HTMLElement>("[data-player-mute]")!;
  const settingsBtn = overlay.querySelector<HTMLElement>("[data-player-settings-btn]")!;
  const fullscreenBtn = overlay.querySelector<HTMLElement>("[data-player-fullscreen]")!;
  const center = overlay.querySelector<HTMLElement>("[data-player-center]")!;
  const playGate = overlay.querySelector<HTMLElement>(".tv-player-playgate")!;
  const settingsEl = overlay.querySelector<HTMLElement>("[data-player-settings]")!;
  const nextEl = overlay.querySelector<HTMLElement>("[data-player-next]")!;
  const nextLabel = overlay.querySelector<HTMLElement>("[data-player-next-label]")!;
  const prevBtn = overlay.querySelector<HTMLElement>("[data-player-prev]")!;
  const nextEpBtn = overlay.querySelector<HTMLElement>("[data-player-next-ep]")!;
  const loadingEl = overlay.querySelector<HTMLElement>("[data-player-loading]")!;
  const seekFlashEl = overlay.querySelector<HTMLElement>("[data-player-seek-flash]")!;

  let seekFlashTimer: number | null = null;
  const flashSeek = (side: "left" | "right", amount: number) => {
    seekFlashEl.hidden = false;
    seekFlashEl.className = `tv-player-seek-flash is-${side}`;
    seekFlashEl.innerHTML = `
      <div class="tv-player-seek-flash-icon">${side === "left" ? icons.rewind : icons.forward}</div>
      <span>${amount} ثانیه</span>
    `;
    if (seekFlashTimer !== null) window.clearTimeout(seekFlashTimer);
    seekFlashTimer = window.setTimeout(() => {
      seekFlashEl.hidden = true;
    }, 700);
  };

  let hideTimer: number | null = null;
  let settingsView: SettingsView | null = null;
  let nextTimer: number | null = null;
  let nextCountdown = 10;
  let endedHandled = false;
  let isFs = false;

  const settingsOpen = () => settingsView !== null;

  const showHud = (persist = false) => {
    overlay.classList.add("is-hud-visible");
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    if (persist || settingsOpen() || !nextEl.hidden) return;
    hideTimer = window.setTimeout(() => {
      if (controller.getSnapshot().isPlaying && !settingsOpen() && nextEl.hidden) {
        overlay.classList.remove("is-hud-visible");
      }
    }, 5000);
  };

  const syncFullscreenIcon = () => {
    isFs = Boolean(
      document.fullscreenElement === playerRoot ||
        document.fullscreenElement === overlay ||
        document.fullscreenElement === video,
    );
    fullscreenBtn.innerHTML = isFs ? icons.fullscreenExit : icons.fullscreen;
  };

  const toggleFullscreen = async () => {
    try {
      if (
        document.fullscreenElement === playerRoot ||
        document.fullscreenElement === overlay ||
        document.fullscreenElement === video
      ) {
        await document.exitFullscreen?.();
      } else {
        const target = playerRoot as HTMLElement & { webkitRequestFullscreen?: () => void };
        if (target.requestFullscreen) await target.requestFullscreen();
        else target.webkitRequestFullscreen?.();
      }
    } catch {
      /* fullscreen support varies */
    }
    syncFullscreenIcon();
  };

  const closeSettings = (refocus = true) => {
    settingsView = null;
    settingsEl.hidden = true;
    settingsEl.innerHTML = "";
    settingsBtn.classList.remove("is-open");
    invalidateFocusCache();
    if (refocus) focusElement(settingsBtn);
    showHud();
  };

  const focusSettingsFirst = () => {
    const active =
      settingsEl.querySelector<HTMLElement>(".tv-player-settings-option.is-active") ||
      settingsEl.querySelector<HTMLElement>(".tv-player-settings-row") ||
      settingsEl.querySelector<HTMLElement>(".tv-player-settings-option") ||
      settingsEl.querySelector<HTMLElement>("[data-tv-focusable]");
    if (active) focusElement(active);
  };

  const renderSettings = (view: SettingsView, snap: PlayerSnapshot) => {
    settingsView = view;
    settingsBtn.classList.add("is-open");

    const showQuality = snap.levels.length > 0;
    const showAudio = snap.audioOptions.length > 1;
    const showSubtitle = snap.hasSubtitle || snap.subtitleOptions.some((s) => s.index >= 0);
    // Speed always available (like cinema-front)

    if (view === "root") {
      const rows: string[] = [];
      if (showQuality) {
        rows.push(`
          <button type="button" class="tv-player-settings-row" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings" data-player-action="settings-open" data-value="quality">
            <span class="tv-player-settings-label">کیفیت</span>
            <span class="tv-player-settings-value"><span>${esc(qualitySummary(snap))}</span>${icons.chevronLeft}</span>
          </button>`);
      }
      if (showAudio) {
        rows.push(`
          <button type="button" class="tv-player-settings-row" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings" data-player-action="settings-open" data-value="audio">
            <span class="tv-player-settings-label">صدا</span>
            <span class="tv-player-settings-value"><span>${esc(audioSummary(snap))}</span>${icons.chevronLeft}</span>
          </button>`);
      }
      if (showSubtitle) {
        rows.push(`
          <button type="button" class="tv-player-settings-row" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings" data-player-action="settings-open" data-value="subtitle">
            <span class="tv-player-settings-label">زیرنویس</span>
            <span class="tv-player-settings-value"><span>${esc(subtitleSummary(snap))}</span>${icons.chevronLeft}</span>
          </button>`);
      }
      rows.push(`
        <button type="button" class="tv-player-settings-row" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings" data-player-action="settings-open" data-value="speed">
          <span class="tv-player-settings-label">سرعت</span>
          <span class="tv-player-settings-value"><span>${esc(speedSummary(snap))}</span>${icons.chevronLeft}</span>
        </button>`);

      settingsEl.innerHTML = `
        <div class="tv-player-settings-panel" dir="rtl">
          <div class="tv-player-settings-head">
            <button type="button" class="tv-player-settings-close" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-head" data-player-action="settings-close" aria-label="بستن">${icons.close}</button>
            <strong class="tv-player-settings-title">تنظیمات</strong>
          </div>
          <div class="tv-player-settings-list">${rows.join("")}</div>
        </div>`;
    } else {
      const titles: Record<Exclude<SettingsView, "root">, string> = {
        quality: "کیفیت",
        audio: "صدا",
        subtitle: "زیرنویس",
        speed: "سرعت",
      };
      let optionsHtml = "";
      if (view === "quality") {
        const levels = [{ id: -1, label: "خودکار" }, ...snap.levels];
        optionsHtml = levels
          .map(
            (level) => `
            <button type="button" class="tv-player-settings-option${snap.selectedQuality === level.id ? " is-active" : ""}"
              data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-sub"
              data-player-action="pick-quality" data-value="${level.id}">${esc(level.label)}</button>`,
          )
          .join("");
      } else if (view === "audio") {
        optionsHtml = snap.audioOptions
          .map(
            (opt) => `
            <button type="button" class="tv-player-settings-option${snap.selectedAudio === opt.id ? " is-active" : ""}"
              data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-sub"
              data-player-action="pick-audio" data-value="${esc(opt.id)}">${esc(opt.label)}</button>`,
          )
          .join("");
      } else if (view === "subtitle") {
        optionsHtml = snap.subtitleOptions
          .map(
            (opt) => `
            <button type="button" class="tv-player-settings-option${snap.selectedSubtitle === opt.index ? " is-active" : ""}"
              data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-sub"
              data-player-action="pick-subtitle" data-value="${opt.index}">${esc(opt.label)}</button>`,
          )
          .join("");
      } else if (view === "speed") {
        optionsHtml = SPEED_RATES.map(
          (rate) => `
            <button type="button" class="tv-player-settings-option${snap.playbackRate === rate ? " is-active" : ""}"
              data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-sub"
              data-player-action="pick-speed" data-value="${rate}">${rate === 1 ? "1x" : `${rate}x`}</button>`,
        ).join("");
      }

      settingsEl.innerHTML = `
        <div class="tv-player-settings-panel" dir="rtl">
          <div class="tv-player-settings-head">
            <button type="button" class="tv-player-settings-close" data-tv-focusable data-tv-zone="player" data-tv-row="player-settings-head" data-player-action="settings-back" aria-label="بازگشت">${icons.back}</button>
            <strong class="tv-player-settings-title">${titles[view]}</strong>
          </div>
          <div class="tv-player-settings-list">${optionsHtml}</div>
        </div>`;
    }

    settingsEl.hidden = false;
    showHud(true);
    invalidateFocusCache();
    window.setTimeout(() => focusSettingsFirst(), 0);
  };

  const openSettingsRoot = () => {
    renderSettings("root", controller.getSnapshot());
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
    closeSettings(false);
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
    nextLabel.textContent = `قسمت بعد در ${nextCountdown} ثانیه: ${source.nextEpisode.title}`;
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
      nextLabel.textContent = `قسمت بعد در ${nextCountdown} ثانیه: ${source.nextEpisode?.title || ""}`;
    }, 1000);
  };

  const paint = (snap: PlayerSnapshot) => {
    const pct = snap.duration > 0 ? (snap.currentTime / snap.duration) * 100 : 0;
    const buf = snap.duration > 0 ? (snap.bufferedEnd / snap.duration) * 100 : 0;
    const clamped = Math.max(0, Math.min(100, pct));
    progressEl.style.width = `${clamped}%`;
    bufferEl.style.width = `${Math.max(0, Math.min(100, buf))}%`;
    thumbEl.style.left = `${clamped}%`;
    currentEl.textContent = formatTime(snap.currentTime);
    durationEl.textContent = formatTime(snap.duration);
    toggleBtn.innerHTML = snap.isPlaying ? icons.pause : icons.play;
    playGate.innerHTML = snap.isPlaying ? icons.pause : icons.play;
    muteBtn.innerHTML = snap.isMuted || snap.volume === 0 ? icons.volumeOff : icons.volume;
    center.hidden = snap.isPlaying;
    loadingEl.hidden = !(snap.isBuffering && !snap.error && !snap.isEnded);
    statusEl.textContent = snap.error || "";
    statusEl.classList.toggle("is-error", Boolean(snap.error));

    // Hide settings gear only when literally nothing configurable exists (speed always does).
    settingsBtn.hidden = false;

    if (settingsView) {
      // Keep open panel labels fresh without stealing focus on every tick.
      const panel = settingsEl.querySelector(".tv-player-settings-panel");
      if (panel && settingsView === "root") {
        const q = settingsEl.querySelector('[data-value="quality"] .tv-player-settings-value span');
        const a = settingsEl.querySelector('[data-value="audio"] .tv-player-settings-value span');
        const s = settingsEl.querySelector('[data-value="subtitle"] .tv-player-settings-value span');
        const sp = settingsEl.querySelector('[data-value="speed"] .tv-player-settings-value span');
        if (q) q.textContent = qualitySummary(snap);
        if (a) a.textContent = audioSummary(snap);
        if (s) s.textContent = subtitleSummary(snap);
        if (sp) sp.textContent = speedSummary(snap);
      }
    }

    if (snap.isEnded && source.nextEpisode && !endedHandled) {
      startNextCountdown();
    }

    if (
      snap.isPlaying &&
      snap.duration > 0 &&
      snap.currentTime / snap.duration > 0.8 &&
      source.nextEpisode
    ) {
      nextEpBtn.hidden = false;
      nextEpBtn.classList.add("is-accent");
    } else if (!source.nextEpisode) {
      nextEpBtn.hidden = true;
      nextEpBtn.classList.remove("is-accent");
    } else {
      nextEpBtn.classList.remove("is-accent");
    }
  };

  const unsub = controller.onChange(paint);
  updateNavButtons();

  const onFsChange = () => syncFullscreenIcon();
  document.addEventListener("fullscreenchange", onFsChange);

  const close = () => {
    if (hideTimer !== null) window.clearTimeout(hideTimer);
    if (nextTimer !== null) window.clearInterval(nextTimer);
    if (seekFlashTimer !== null) window.clearTimeout(seekFlashTimer);
    window.removeEventListener("keydown", onKeyDown, true);
    document.removeEventListener("fullscreenchange", onFsChange);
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
    if (action === "mute") controller.setMuted(!controller.getSnapshot().isMuted);
    if (action === "fullscreen") void toggleFullscreen();
    if (action === "settings") {
      if (settingsOpen()) closeSettings();
      else openSettingsRoot();
      return;
    }
    if (action === "settings-close") {
      closeSettings();
      return;
    }
    if (action === "settings-back") {
      renderSettings("root", controller.getSnapshot());
      return;
    }
    if (action === "settings-open") {
      const next = value as SettingsView;
      if (next === "quality" || next === "audio" || next === "subtitle" || next === "speed") {
        renderSettings(next, controller.getSnapshot());
      }
      return;
    }
    if (action === "pick-quality") {
      controller.setLevel(Number(value));
      renderSettings("root", controller.getSnapshot());
      return;
    }
    if (action === "pick-audio") {
      void controller.setAudioTrack(value).then(() => renderSettings("root", controller.getSnapshot()));
      return;
    }
    if (action === "pick-subtitle") {
      void controller.setSubtitleTrack(Number(value)).then(() =>
        renderSettings("root", controller.getSnapshot()),
      );
      return;
    }
    if (action === "pick-speed") {
      controller.setPlaybackRate(Number(value));
      renderSettings("root", controller.getSnapshot());
      return;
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
        const duration = controller.getSnapshot().duration;
        if (duration > 0) controller.seekTo(ratio * duration);
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!overlay.isConnected) return;
    if (isBackKey(event)) {
      if (settingsView && settingsView !== "root") {
        event.preventDefault();
        event.stopPropagation();
        renderSettings("root", controller.getSnapshot());
        return;
      }
      if (settingsOpen()) {
        event.preventDefault();
        event.stopPropagation();
        closeSettings();
        return;
      }
      if (!nextEl.hidden) {
        event.preventDefault();
        event.stopPropagation();
        cancelNextEpisode();
        return;
      }
      return;
    }

    const hudHidden = !overlay.classList.contains("is-hud-visible");
    const key = event.key;
    const active = document.activeElement as HTMLElement | null;
    const onSeekbar = Boolean(active?.closest?.("[data-player-action='seekbar']"));

    if (hudHidden && (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown")) {
      event.preventDefault();
      event.stopPropagation();
      showHud();
      if (key === "ArrowLeft") {
        controller.seek(-10);
        flashSeek("left", 10);
      }
      if (key === "ArrowRight") {
        controller.seek(10);
        flashSeek("right", 10);
      }
      if (key === "ArrowUp") controller.setVolume(controller.getSnapshot().volume + 0.1);
      if (key === "ArrowDown") controller.setVolume(controller.getSnapshot().volume - 0.1);
      return;
    }

    if (!hudHidden && onSeekbar && (key === "ArrowLeft" || key === "ArrowRight")) {
      event.preventDefault();
      event.stopPropagation();
      const amount = key === "ArrowLeft" ? -10 : 10;
      controller.seek(amount);
      flashSeek(key === "ArrowLeft" ? "left" : "right", 10);
      showHud();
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
    if (key === "f" || key === "F") {
      event.preventDefault();
      showHud();
      void toggleFullscreen();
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
    loadingEl.hidden = false;
    statusEl.textContent = "";
    await controller.load(source);
    loadingEl.hidden = true;
    source = controller.getSource() || source;
    updateNavButtons();
    showHud();
    if (toggleBtn) focusElement(toggleBtn);
  } catch (error) {
    loadingEl.hidden = true;
    statusEl.textContent = error instanceof Error ? error.message : "خطای پخش";
    statusEl.classList.add("is-error");
    const back = overlay.querySelector<HTMLElement>('[data-player-action="close"]');
    if (back) focusElement(back);
  }
}

export function isPlayerOpen(): boolean {
  return Boolean(document.querySelector("[data-tv-player]"));
}
