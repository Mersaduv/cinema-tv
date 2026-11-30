import { icons } from "./icons";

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
    kind === "movie"
      ? `#/movie/${encodeURIComponent(slug)}`
      : `#/series-detail/${encodeURIComponent(slug)}`;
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

export function renderRail(
  title: string,
  cardsHtml: string,
  moreHref?: string,
): string {
  const hasCards = Boolean(cardsHtml && cardsHtml.trim());
  if (!hasCards) return "";

  const more = moreHref
    ? `<button type="button" class="rail-more" data-tv-focusable data-nav="${escapeAttr(moreHref)}">
         <span>مشاهده بیشتر</span>
         ${icons.more}
       </button>`
    : "";

  return `
    <section class="rail">
      <div class="rail-head">
        <h2 class="rail-title">${escapeHtml(title)}</h2>
        ${more}
      </div>
      <div class="rail-track">
        ${cardsHtml}
        ${
          moreHref
            ? `<button type="button" class="poster-card rail-more-card" data-tv-focusable data-nav="${escapeAttr(moreHref)}">
                 <div class="poster-thumb more-thumb">
                   <span>مشاهده<br/>بیشتر</span>
                 </div>
               </button>`
            : ""
        }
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
