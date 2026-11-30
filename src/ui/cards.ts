export type CatalogCard = {
  id?: number | string;
  title?: string;
  name?: string;
  slug?: string;
  poster_url?: string | null;
  poster?: string | null;
  kind?: "movie" | "series";
  type?: string;
};

function posterOf(item: CatalogCard): string {
  return item.poster_url || item.poster || "";
}

export function renderPosterCard(
  item: CatalogCard,
  kind: "movie" | "series",
): string {
  const title = item.title || item.name || "بدون عنوان";
  const slug = item.slug || String(item.id || "");
  const href =
    kind === "movie" ? `#/movie/${encodeURIComponent(slug)}` : `#/series-detail/${encodeURIComponent(slug)}`;
  const poster = posterOf(item);

  return `
    <button
      type="button"
      class="poster-card"
      data-tv-focusable
      data-nav="${href}"
      title="${escapeAttr(title)}"
    >
      <div class="poster-thumb" style="${poster ? `background-image:url('${escapeAttr(poster)}')` : ""}">
        <span class="poster-tag">${kind === "movie" ? "فیلم" : "سریال"}</span>
      </div>
      <div class="poster-title">${escapeHtml(title)}</div>
    </button>
  `;
}

export function renderRail(title: string, cardsHtml: string): string {
  return `
    <section class="rail">
      <h2 class="rail-title">${escapeHtml(title)}</h2>
      <div class="rail-track">
        ${cardsHtml || `<div class="empty">موردی نیست</div>`}
      </div>
    </section>
  `;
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
