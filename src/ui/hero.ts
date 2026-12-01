export type HeroCardMeta = {
  title?: string;
  kind?: "movie" | "series";
  poster?: string;
  backdrop?: string;
  year?: string | number | null;
  rating?: string | number | null;
  genres?: string;
  dubbed?: boolean;
  subtitle?: boolean;
  audio?: string;
  age?: string;
  duration?: string;
};

let heroRaf = 0;
let pendingMeta: HeroCardMeta | null = null;

export function emptyHeroHtml(): string {
  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite">
      <div class="tv-hero-poster" id="tv-hero-poster" data-hero-poster></div>
      <div class="tv-hero-copy">
        <p class="eyebrow">Cinema</p>
        <h1 class="tv-hero-title" data-hero-title>یک عنوان را انتخاب کنید</h1>
        <div class="tv-hero-chips" data-hero-chips></div>
        <div class="tv-hero-panels" data-hero-panels>
          <div class="info-panel">
            <div class="info-label">دسته‌بندی</div>
            <div class="info-value" data-hero-genres>—</div>
          </div>
          <div class="info-panel">
            <div class="info-label">زبان‌های صوتی</div>
            <div class="info-value" data-hero-audio>—</div>
          </div>
        </div>
        <p class="muted" data-hero-hint>با ریموت یا کلیدهای جهت‌دار روی کارت‌ها حرکت کنید.</p>
      </div>
    </section>
  `;
}

export function renderHeroFromMeta(meta: HeroCardMeta): string {
  // Initial SSR-like paint; later updates mutate in place for speed.
  const kindLabel = meta.kind === "series" ? "سریال" : "فیلم";
  const rating =
    meta.rating !== undefined && meta.rating !== null && meta.rating !== ""
      ? `${toFa(String(meta.rating))} IMDb`
      : "";
  const year = meta.year ? toFa(String(meta.year)) : "";
  const chips = [
    `<span class="chip">${kindLabel}</span>`,
    rating ? `<span class="chip ghost">${rating}</span>` : "",
    year ? `<span class="chip ghost">${year}</span>` : "",
    meta.age ? `<span class="chip ghost">${escapeHtml(meta.age)}</span>` : "",
    meta.duration ? `<span class="chip ghost">${escapeHtml(meta.duration)}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const audio =
    meta.audio ||
    [meta.dubbed ? "دوبله فارسی" : "", meta.subtitle ? "زیرنویس" : ""]
      .filter(Boolean)
      .join(" · ") ||
    "—";
  const poster = meta.poster || "";
  const backdrop = meta.backdrop || meta.poster || "";

  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite" style="${
      backdrop
        ? `background-image:linear-gradient(270deg,rgba(5,7,11,.94) 12%,rgba(5,7,11,.62) 48%,rgba(5,7,11,.28)),url('${escapeAttr(backdrop)}')`
        : ""
    }">
      <div class="tv-hero-poster" id="tv-hero-poster" data-hero-poster style="${
        poster ? `background-image:url('${escapeAttr(poster)}')` : ""
      }"></div>
      <div class="tv-hero-copy">
        <h1 class="tv-hero-title" data-hero-title>${escapeHtml(meta.title || "بدون عنوان")}</h1>
        <div class="tv-hero-chips" data-hero-chips>${chips}</div>
        <div class="tv-hero-panels" data-hero-panels>
          <div class="info-panel">
            <div class="info-label">دسته‌بندی</div>
            <div class="info-value" data-hero-genres>${escapeHtml(meta.genres || "—")}</div>
          </div>
          <div class="info-panel">
            <div class="info-label">زبان‌های صوتی</div>
            <div class="info-value" data-hero-audio>${escapeHtml(audio)}</div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function paintHero(root: ParentNode, meta: HeroCardMeta): void {
  const hero = root.querySelector<HTMLElement>("#tv-hero");
  if (!hero) return;

  const title = hero.querySelector<HTMLElement>("[data-hero-title]");
  const chips = hero.querySelector<HTMLElement>("[data-hero-chips]");
  const genres = hero.querySelector<HTMLElement>("[data-hero-genres]");
  const audioEl = hero.querySelector<HTMLElement>("[data-hero-audio]");
  const poster = hero.querySelector<HTMLElement>("[data-hero-poster]");
  const hint = hero.querySelector<HTMLElement>("[data-hero-hint]");

  if (title) title.textContent = meta.title || "بدون عنوان";
  if (genres) genres.textContent = meta.genres || "—";

  const audio =
    meta.audio ||
    [meta.dubbed ? "دوبله فارسی" : "", meta.subtitle ? "زیرنویس" : ""]
      .filter(Boolean)
      .join(" · ") ||
    "—";
  if (audioEl) audioEl.textContent = audio;
  if (hint) hint.hidden = true;

  if (chips) {
    const kindLabel = meta.kind === "series" ? "سریال" : "فیلم";
    const rating =
      meta.rating !== undefined && meta.rating !== null && meta.rating !== ""
        ? `${toFa(String(meta.rating))} IMDb`
        : "";
    const year = meta.year ? toFa(String(meta.year)) : "";
    chips.innerHTML = [
      `<span class="chip">${kindLabel}</span>`,
      rating ? `<span class="chip ghost">${rating}</span>` : "",
      year ? `<span class="chip ghost">${year}</span>` : "",
      meta.age ? `<span class="chip ghost">${escapeHtml(meta.age)}</span>` : "",
      meta.duration ? `<span class="chip ghost">${escapeHtml(meta.duration)}</span>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  const backdrop = meta.backdrop || meta.poster || "";
  if (backdrop) {
    hero.style.backgroundImage = `linear-gradient(270deg,rgba(5,7,11,.94) 12%,rgba(5,7,11,.62) 48%,rgba(5,7,11,.28)),url('${backdrop.replace(/'/g, "%27")}')`;
  }
  if (poster) {
    poster.style.backgroundImage = meta.poster ? `url('${meta.poster.replace(/'/g, "%27")}')` : "";
  }
}

export function updateHero(root: ParentNode, meta: HeroCardMeta): void {
  pendingMeta = meta;
  if (heroRaf) return;
  heroRaf = window.requestAnimationFrame(() => {
    heroRaf = 0;
    if (pendingMeta) paintHero(root, pendingMeta);
  });
}

export function metaFromFocusable(el: HTMLElement | null): HeroCardMeta | null {
  if (!el) return null;
  const raw = el.getAttribute("data-card");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as HeroCardMeta;
  } catch {
    return null;
  }
}

export function bindHeroFocus(root: ParentNode): void {
  const onFocus = (event: Event) => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-card]");
    if (!target) return;
    // Only update hero on home page host.
    if (!root.querySelector("#tv-hero-host")) return;
    const meta = metaFromFocusable(target);
    if (meta) updateHero(root, meta);
  };

  root.addEventListener("focusin", onFocus);
  root.addEventListener("tv-focus", onFocus);
}

function toFa(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, "&#39;");
}
