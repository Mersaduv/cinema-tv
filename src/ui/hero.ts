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

export function emptyHeroHtml(): string {
  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite">
      <div class="tv-hero-copy">
        <p class="eyebrow">Cinema</p>
        <h1 class="tv-hero-title">یک عنوان را انتخاب کنید</h1>
        <p class="muted">با ریموت یا کلیدهای جهت‌دار روی کارت‌ها حرکت کنید.</p>
      </div>
      <div class="tv-hero-poster" id="tv-hero-poster"></div>
    </section>
  `;
}

export function renderHeroFromMeta(meta: HeroCardMeta): string {
  const kindLabel = meta.kind === "series" ? "سریال" : "فیلم";
  const rating =
    meta.rating !== undefined && meta.rating !== null && meta.rating !== ""
      ? `${toFa(String(meta.rating))} IMDb`
      : "";
  const year = meta.year ? toFa(String(meta.year)) : "";
  const age = meta.age || "";
  const duration = meta.duration || "";
  const genres = meta.genres || "—";
  const audio =
    meta.audio ||
    [meta.dubbed ? "دوبله فارسی" : "", meta.subtitle ? "زیرنویس" : ""]
      .filter(Boolean)
      .join(" · ") ||
    "—";

  const chips = [
    `<span class="chip">${kindLabel}</span>`,
    rating ? `<span class="chip ghost">${rating}</span>` : "",
    year ? `<span class="chip ghost">${year}</span>` : "",
    age ? `<span class="chip ghost">${age}</span>` : "",
    duration ? `<span class="chip ghost">${duration}</span>` : "",
  ]
    .filter(Boolean)
    .join("");

  const poster = meta.poster
    ? `style="background-image:url('${escapeAttr(meta.poster)}')"`
    : "";
  const backdrop = meta.backdrop || meta.poster || "";

  return `
    <section class="tv-hero" id="tv-hero" aria-live="polite" style="${
      backdrop
        ? `background-image:linear-gradient(90deg,rgba(11,13,18,.92) 18%,rgba(11,13,18,.55) 55%,rgba(11,13,18,.2)),url('${escapeAttr(backdrop)}')`
        : ""
    }">
      <div class="tv-hero-copy">
        <h1 class="tv-hero-title">${escapeHtml(meta.title || "بدون عنوان")}</h1>
        <div class="tv-hero-chips">${chips}</div>
        <div class="tv-hero-panels">
          <div class="info-panel">
            <div class="info-label">دسته‌بندی</div>
            <div class="info-value">${escapeHtml(genres)}</div>
          </div>
          <div class="info-panel">
            <div class="info-label">زبان‌های صوتی</div>
            <div class="info-value">${escapeHtml(audio)}</div>
          </div>
        </div>
      </div>
      <div class="tv-hero-poster" id="tv-hero-poster" ${poster}></div>
    </section>
  `;
}

export function updateHero(root: ParentNode, meta: HeroCardMeta): void {
  const host = root.querySelector("#tv-hero-host") || root.querySelector("#tv-main");
  if (!host) return;
  const existing = host.querySelector("#tv-hero");
  const html = renderHeroFromMeta(meta);
  if (existing) {
    existing.outerHTML = html;
  } else {
    const wrap = host.querySelector("#tv-hero-host");
    if (wrap) wrap.innerHTML = html;
  }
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
