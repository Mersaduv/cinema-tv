import { cssUrl, mediaUrl } from "../lib/mediaUrl";
import { listWatchHistory, type WatchHistoryItem } from "../player/progress";

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toFa(value: string | number): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function historyCard(item: WatchHistoryItem, index: number): string {
  const poster = mediaUrl(item.posterUrl || "");
  const kindLabel = item.mediaType === "series" ? "سریال" : "فیلم";
  const epLabel =
    item.mediaType === "series" && item.seasonNumber && item.episodeNumber
      ? `فصل ${toFa(item.seasonNumber)} · قسمت ${toFa(item.episodeNumber)}`
      : "";
  const progress =
    item.percent > 0
      ? `<div class="history-progress" aria-hidden="true"><span style="width:${item.percent}%"></span></div>`
      : "";

  return `
    <button
      type="button"
      class="poster-card history-card"
      tabindex="0"
      data-tv-focusable
      data-tv-zone="rails"
      data-tv-row="history-grid"
      ${index === 0 ? 'data-tv-autofocus="1"' : ""}
      data-nav="${esc(item.href)}"
      title="${esc(item.title)}"
    >
      <div class="poster-thumb"${poster ? ` style="background-image:url('${cssUrl(poster)}')"` : ""}>
        ${
          poster
            ? `<img class="poster-thumb-img" src="${esc(poster)}" alt="" loading="lazy" decoding="async" draggable="false" />`
            : `<div class="history-thumb-fallback">${esc(kindLabel)}</div>`
        }
        <div class="poster-tags">
          <span class="poster-tag">${kindLabel}</span>
        </div>
        ${progress}
      </div>
      <div class="poster-title movie-poster-title">
        <span class="movie-poster-title-text">${esc(item.title || "بدون عنوان")}</span>
        ${epLabel ? `<span class="history-ep-meta">${esc(epLabel)}</span>` : ""}
      </div>
    </button>
  `;
}

/** Recently played / watch history from local player progress (tv.movie.af-style). */
export function renderHistoryScreen(): string {
  const items = listWatchHistory();

  if (!items.length) {
    return `
      <div class="page history-page movie-section" data-history-page="1">
        <div class="catalog-toolbar">
          <h1 class="catalog-title">تاریخچه تماشا</h1>
        </div>
        <div class="profile-empty">
          <p>هنوز چیزی پخش نکرده‌اید.</p>
          <button
            type="button"
            class="btn primary"
            data-tv-focusable
            data-tv-zone="rails"
            data-tv-row="history-actions"
            data-tv-autofocus="1"
            data-nav="#/home"
          >رفتن به خانه</button>
        </div>
      </div>
    `;
  }

  return `
    <div class="page history-page movie-section" data-history-page="1">
      <div class="catalog-toolbar">
        <h1 class="catalog-title">تاریخچه تماشا</h1>
      </div>
      <div class="poster-grid catalog-poster-grid history-grid">
        ${items.map((item, index) => historyCard(item, index)).join("")}
      </div>
    </div>
  `;
}
