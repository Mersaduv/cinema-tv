import {
  focusElement,
  invalidateFocusCache,
  isActivateKey,
  isBackKey,
} from "../lib/focus";
import { youtubeEmbedUrl } from "../lib/youtube";
import { icons } from "../ui/icons";
import { closePlayerScreen } from "./PlayerScreen";

export type OpenYoutubeTrailerOptions = {
  host: HTMLElement;
  title: string;
  videoId: string;
  onClose?: () => void;
};

let activeClose: (() => void) | null = null;

export function closeYoutubeTrailer(): void {
  activeClose?.();
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Full-screen YouTube embed overlay for detail trailers (HTML5 video cannot play YT URLs). */
export function openYoutubeTrailer(options: OpenYoutubeTrailerOptions): void {
  // Close any HTML5 player first (safe: no YouTube overlay yet).
  closePlayerScreen();
  closeYoutubeTrailer();

  const { host, title, videoId, onClose } = options;
  const overlay = document.createElement("div");
  overlay.className = "player-overlay modal-overlay tv-player-overlay tv-youtube-overlay";
  overlay.setAttribute("data-tv-player", "1");
  overlay.setAttribute("data-tv-youtube-trailer", "1");
  overlay.innerHTML = `
    <div class="tv-player tv-youtube-player" dir="rtl" role="dialog" aria-modal="true" aria-label="تریلر">
      <div class="tv-youtube-frame-wrap">
        <iframe
          class="tv-youtube-frame"
          src="${esc(youtubeEmbedUrl(videoId))}"
          title="${esc(title)}"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowfullscreen
          referrerpolicy="strict-origin-when-cross-origin"
        ></iframe>
      </div>
      <div class="tv-player-chrome is-visible">
        <div class="tv-player-top">
          <div class="tv-player-top-start">
            <button
              type="button"
              class="tv-player-back is-icon-only"
              data-tv-focusable
              data-tv-zone="player"
              data-tv-row="player-top"
              data-tv-autofocus="1"
              data-youtube-action="close"
              aria-label="بازگشت"
            >
              <span class="tv-player-back-icon" aria-hidden="true">${icons.back}</span>
            </button>
            <div class="tv-player-title" dir="auto">${esc(title)}</div>
          </div>
        </div>
      </div>
    </div>
  `;

  host.appendChild(overlay);

  const close = () => {
    if (activeClose !== close) return;
    activeClose = null;
    window.removeEventListener("keydown", onKeyDown, true);
    overlay.remove();
    invalidateFocusCache();
    onClose?.();
  };
  activeClose = close;

  const backBtn = overlay.querySelector<HTMLElement>('[data-youtube-action="close"]');
  backBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    close();
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (isBackKey(event)) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (isActivateKey(event)) {
      const active = document.activeElement as HTMLElement | null;
      if (active && overlay.contains(active) && active.matches("button, [data-tv-focusable]")) {
        event.preventDefault();
        active.click();
      }
    }
  };
  window.addEventListener("keydown", onKeyDown, true);

  invalidateFocusCache();
  if (backBtn) focusElement(backBtn);
}
