import { cssUrl, mediaUrl } from "../lib/mediaUrl";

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

function audioLabel(meta: HeroCardMeta): string {
  const fromMeta = (meta.audio || "").trim();
  if (fromMeta && fromMeta !== "—") return fromMeta;
  return [meta.dubbed ? "دوبله فارسی" : "", meta.subtitle ? "زیرنویس" : ""]
    .filter(Boolean)
    .join(" · ");
}

function genreLabel(meta: HeroCardMeta): string {
  const value = (meta.genres || "").trim();
  return value && value !== "—" ? value : "";
}

function panelsHtml(meta: HeroCardMeta): string {
  const genres = genreLabel(meta);
  const audio = audioLabel(meta);
  const panels = [
    genres
      ? `<div class="info-panel" data-hero-genres-panel>
            <div class="info-label">ژانر</div>
            <div class="info-value" data-hero-genres>${escapeHtml(genres)}</div>
          </div>`
      : "",
    audio
      ? `<div class="info-panel" data-hero-audio-panel>
            <div class="info-label">زبان‌های صوتی</div>
            <div class="info-value" data-hero-audio>${escapeHtml(audio)}</div>
          </div>`
      : "",
  ]
    .filter(Boolean)
    .join("");
  return panels
    ? `<div class="tv-hero-panels" data-hero-panels>${panels}</div>`
    : `<div class="tv-hero-panels" data-hero-panels hidden></div>`;
}

export function emptyHeroHtml(): string {
  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite">
      <div class="tv-hero-poster" id="tv-hero-poster" data-hero-poster></div>
      <div class="tv-hero-copy">
        <p class="eyebrow">Cinema</p>
        <h1 class="tv-hero-title" data-hero-title>یک عنوان را انتخاب کنید</h1>
        <div class="tv-hero-chips" data-hero-chips></div>
        <div class="tv-hero-panels" data-hero-panels hidden></div>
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
      ? `<span class="chip ghost"><span class="chip-imdb-score">${toFa(String(meta.rating))}</span> IMDb</span>`
      : "";
  const year = meta.year ? toFa(String(meta.year)) : "";
  const age = formatAgePlus(meta.age);
  const chips = [
    `<span class="chip">${kindLabel}</span>`,
    rating,
    year ? `<span class="chip ghost">${year}</span>` : "",
    age ? `<span class="chip ghost">${escapeHtml(age)}</span>` : "",
    meta.duration ? `<span class="chip ghost">${escapeHtml(meta.duration)}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const poster = mediaUrl(meta.poster || "");
  const backdrop = mediaUrl(meta.backdrop || meta.poster || "");

  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite" style="${
      backdrop
        ? `background-image:linear-gradient(to left,rgba(5,7,11,.94) 12%,rgba(5,7,11,.62) 48%,rgba(5,7,11,.28)),url('${cssUrl(backdrop)}')`
        : ""
    }">
      <div class="tv-hero-poster" id="tv-hero-poster" data-hero-poster style="${
        poster ? `background-image:url('${cssUrl(poster)}')` : ""
      }"></div>
      <div class="tv-hero-copy">
        <h1 class="tv-hero-title" data-hero-title>${escapeHtml(meta.title || "بدون عنوان")}</h1>
        <div class="tv-hero-chips" data-hero-chips>${chips}</div>
        ${panelsHtml(meta)}
      </div>
    </section>
  `;
}

function paintHero(root: ParentNode, meta: HeroCardMeta): void {
  const hero = root.querySelector<HTMLElement>("#tv-hero");
  if (!hero) return;

  const title = hero.querySelector<HTMLElement>("[data-hero-title]");
  const chips = hero.querySelector<HTMLElement>("[data-hero-chips]");
  const panels = hero.querySelector<HTMLElement>("[data-hero-panels]");
  const hint = hero.querySelector<HTMLElement>("[data-hero-hint]");
  const poster = hero.querySelector<HTMLElement>("[data-hero-poster]");

  if (title) title.textContent = meta.title || "بدون عنوان";
  if (hint) hint.hidden = true;

  if (panels) {
    panels.outerHTML = panelsHtml(meta);
  }

  if (chips) {
    const kindLabel = meta.kind === "series" ? "سریال" : "فیلم";
    const rating =
      meta.rating !== undefined && meta.rating !== null && meta.rating !== ""
        ? `<span class="chip ghost"><span class="chip-imdb-score">${toFa(String(meta.rating))}</span> IMDb</span>`
        : "";
    const year = meta.year ? toFa(String(meta.year)) : "";
    const age = formatAgePlus(meta.age);
    chips.innerHTML = [
      `<span class="chip">${kindLabel}</span>`,
      rating,
      year ? `<span class="chip ghost">${year}</span>` : "",
      age ? `<span class="chip ghost">${escapeHtml(age)}</span>` : "",
      meta.duration ? `<span class="chip ghost">${escapeHtml(meta.duration)}</span>` : "",
    ]
      .filter(Boolean)
      .join("");
  }

  const backdrop = mediaUrl(meta.backdrop || meta.poster || "");
  if (backdrop) {
    hero.style.backgroundImage = `linear-gradient(to left,rgba(5,7,11,.94) 12%,rgba(5,7,11,.62) 48%,rgba(5,7,11,.28)),url('${cssUrl(backdrop)}')`;
  }
  if (poster) {
    const posterUrl = mediaUrl(meta.poster || "");
    poster.style.backgroundImage = posterUrl ? `url('${cssUrl(posterUrl)}')` : "";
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

function formatAgePlus(value: string | null | undefined): string {
  const raw = (value || "").trim();
  if (!raw || raw === "—") return "";
  const match = raw.match(/(\d{1,2})\s*\+?/);
  if (match) return `${match[1]}+`;
  return raw;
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
