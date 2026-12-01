/**
 * Viewport-aware UI scale for cinema-tv.
 * Mirrors cinema-front intent: cards/hero grow with screen, not fixed tiny px.
 *
 * Base design width ≈ 1600px content (typical 1080p TV minus sidebar).
 * Clamped so 720p stays readable and 4K does not explode.
 */
const MIN = 0.88;
const MAX = 1.35;
const BASE_WIDTH = 1600;

export function computeTvUiScale(width = window.innerWidth): number {
  const raw = width / BASE_WIDTH;
  return Math.round(Math.min(MAX, Math.max(MIN, raw)) * 1000) / 1000;
}

export function applyTvUiScale(): number {
  const scale = computeTvUiScale();
  const root = document.documentElement;
  root.style.setProperty("--tv-ui-scale", String(scale));
  root.dataset.tvScale = String(scale);
  // Slight root font bump so rem-based chrome tracks the screen.
  root.style.fontSize = `${Math.round(16 * Math.min(1.2, Math.max(0.95, scale)))}px`;
  return scale;
}

export function startTvUiScaleWatcher(): () => void {
  applyTvUiScale();
  let raf = 0;
  const onResize = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      applyTvUiScale();
    });
  };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  return () => {
    window.removeEventListener("resize", onResize);
    window.removeEventListener("orientationchange", onResize);
    if (raf) window.cancelAnimationFrame(raf);
  };
}
