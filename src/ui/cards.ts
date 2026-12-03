import { cssUrl, mediaUrl } from "../lib/mediaUrl";
import type { HeroCardMeta } from "./hero";

export type CatalogCard = {
  id?: number | string;
  title?: string;
  name?: string;
  slug?: string;
  poster_url?: string | null;
  poster_blur_url?: string | null;
  poster?: string | null;
  poster_path?: string | null;
  poster_image?: {
    original?: string | null;
    src?: string | null;
    url?: string | null;
  } | null;
  backdrop_url?: string | null;
  kind?: "movie" | "series";
  type?: string;
  content_type?: string;
  release_year?: number | null;
  rating?: number | string | null;
  filter_rating?: number | null;
  has_dubbed_audio?: boolean;
  has_dubbed?: boolean;
  has_subtitle?: boolean | number | string;
  subtitle_source_url?: string | null;
  subtitle_source_path?: string | null;
  genres?: Array<{ name?: string }> | string[];
  details?: {
    genres?: string;
    rating?: number | string | null;
    has_subtitle?: boolean | number | string;
  };
  duration_label?: string;
  age_rating?: string;
  audio_languages?: string;
};

function truthyFlag(value: unknown): boolean {
  if (value === true || value === 1 || value === "1") return true;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    return v === "true" || v === "yes";
  }
  return false;
}

function posterOf(item: CatalogCard): string {
  return mediaUrl(
    item.poster_url ||
      item.poster ||
      item.poster_path ||
      item.poster_image?.original ||
      item.poster_image?.src ||
      item.poster_image?.url ||
      item.poster_blur_url ||
      "",
  );
}

function genreLine(item: CatalogCard): string {
  if (item.details?.genres) return String(item.details.genres);
  if (Array.isArray(item.genres)) {
    return item.genres
      .map((g) => (typeof g === "string" ? g : g?.name || ""))
      .filter(Boolean)
      .join(" - ");
  }
  return "";
}

function ratingOf(item: CatalogCard): string | number | null {
  return item.rating ?? item.filter_rating ?? item.details?.rating ?? null;
}

function kindOf(item: CatalogCard, fallback: "movie" | "series"): "movie" | "series" {
  const raw = item.kind || item.content_type || item.type || fallback;
  return String(raw).includes("series") ? "series" : "movie";
}

export function cardMeta(item: CatalogCard, kind: "movie" | "series"): HeroCardMeta {
  const resolved = kindOf(item, kind);
  return {
    title: item.title || item.name || "بدون عنوان",
    kind: resolved,
    poster: posterOf(item),
    backdrop: mediaUrl(item.backdrop_url) || posterOf(item),
    year: item.release_year ?? null,
    rating: ratingOf(item),
    genres: genreLine(item),
    dubbed: truthyFlag(item.has_dubbed_audio) || truthyFlag(item.has_dubbed),
    subtitle:
      truthyFlag(item.has_subtitle) ||
      truthyFlag(item.details?.has_subtitle) ||
      Boolean(item.subtitle_source_url || item.subtitle_source_path),
    audio: item.audio_languages || undefined,
    age: item.age_rating || undefined,
    duration: item.duration_label || undefined,
  };
}

export function renderPosterCard(
  item: CatalogCard,
  kind: "movie" | "series",
  options?: { row?: string; autofocus?: boolean },
): string {
  const meta = cardMeta(item, kind);
  const slug = item.slug || String(item.id || "");
  const href =
    meta.kind === "movie"
      ? `#/movie/${encodeURIComponent(slug)}`
      : `#/series-detail/${encodeURIComponent(slug)}`;
  const poster = meta.poster || "";
  // Match cinema-front CatalogPosterCard: feature badges first, then kind.
  const tags = [
    meta.dubbed ? { label: "دوبله فارسی", tone: "feature" } : null,
    meta.subtitle ? { label: "زیرنویس", tone: "feature" } : null,
    { label: meta.kind === "movie" ? "فیلم" : "سریال", tone: "kind" },
  ].filter((tag): tag is { label: string; tone: string } => Boolean(tag));

  return `
    <button
      type="button"
      class="poster-card movie-rail-slide"
      tabindex="0"
      data-tv-focusable
      data-tv-zone="rails"
      data-tv-row="${escapeAttr(options?.row || "rail")}"
      ${options?.autofocus ? 'data-tv-autofocus="1"' : ""}
      data-nav="${href}"
      data-card='${escapeAttr(JSON.stringify(meta))}'
      title="${escapeAttr(meta.title || "")}"
    >
      <div class="poster-thumb"${poster ? ` style="background-image:url('${cssUrl(poster)}')"` : ""}>
        ${
          poster
            ? `<img class="poster-thumb-img" src="${escapeAttr(poster)}" alt="" loading="lazy" decoding="async" draggable="false" />`
            : ""
        }
        <div class="poster-tags" data-tv-poster-badge>
          ${tags
            .map(
              (t) =>
                `<span class="poster-tag poster-tag-${t.tone}">${escapeHtml(t.label)}</span>`,
            )
            .join("")}
        </div>
      </div>
      <div class="poster-title movie-poster-title"><span class="movie-poster-title-text">${escapeHtml(meta.title || "")}</span></div>
    </button>
  `;
}

/** End-of-rail "view more" card — matches tv.movie.af style (dots + label under card). */
export function renderMoreCard(moreHref: string, row: string): string {
  return `
    <button
      type="button"
      class="poster-card movie-rail-slide rail-more-card"
      tabindex="0"
      data-tv-focusable
      data-tv-zone="rails"
      data-tv-row="${escapeAttr(row)}"
      data-nav="${escapeAttr(moreHref)}"
      title="مشاهده بیشتر"
    >
      <div class="poster-thumb more-thumb">
        <span class="more-dots" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
      </div>
      <div class="poster-title movie-poster-title"><span class="movie-poster-title-text">مشاهده بیشتر</span></div>
    </button>
  `;
}

export type LatestEpisodeCard = {
  id: number;
  title: string | null;
  season_number: number;
  episode_number: number;
  still_url: string | null;
  series: { slug: string; title: string };
};

export function renderLandscapeEpisodeCard(
  item: LatestEpisodeCard,
  options?: { row?: string; autofocus?: boolean },
): string {
  const still = mediaUrl(item.still_url || "");
  const label = (item.title || "").trim() || item.series.title;
  const meta = `فصل ${item.season_number} · قسمت ${item.episode_number}`;
  const href = `#/series-detail/${encodeURIComponent(item.series.slug)}`;
  return `
    <button
      type="button"
      class="poster-card episode-card movie-rail-slide"
      tabindex="0"
      data-tv-focusable
      data-tv-zone="rails"
      data-tv-row="${escapeAttr(options?.row || "latest-episodes")}"
      ${options?.autofocus ? 'data-tv-autofocus="1"' : ""}
      data-nav="${href}"
      title="${escapeAttr(label)}"
    >
      <div class="episode-thumb"${still ? ` style="background-image:url('${cssUrl(still)}')"` : ""}>
        ${
          still
            ? `<img class="poster-thumb-img" src="${escapeAttr(still)}" alt="" loading="lazy" decoding="async" draggable="false" />`
            : ""
        }
        <span class="episode-play" aria-hidden="true">▶</span>
      </div>
      <div class="poster-title movie-poster-title">
        <span class="movie-poster-title-text">${escapeHtml(label)}</span>
        <span class="episode-meta">${escapeHtml(meta)} · ${escapeHtml(item.series.title)}</span>
      </div>
    </button>
  `;
}

export function renderEpisodeRail(
  title: string,
  items: LatestEpisodeCard[],
  rowId = "latest-episodes",
  autofocusFirst = false,
): string {
  if (!items.length) return "";
  const cards = items
    .map((item, index) =>
      renderLandscapeEpisodeCard(item, {
        row: rowId,
        autofocus: autofocusFirst && index === 0,
      }),
    )
    .join("");
  return `
    <section class="rail" data-rail="${escapeAttr(rowId)}">
      <div class="rail-head">
        <h2 class="rail-title">${escapeHtml(title)}</h2>
      </div>
      <div class="rail-track movie-rail-track rail-track-fit is-landscape">
        ${cards}
      </div>
    </section>
  `;
}

export function renderRail(
  title: string,
  cardsHtml: string,
  moreHref?: string,
  rowId?: string,
): string {
  const hasCards = Boolean(cardsHtml && cardsHtml.trim());
  if (!hasCards) return "";

  const row = rowId || title;

  // Do NOT add rails-slide here — that fixed-height class is only for
  // home immersive Y-slider (progressiveRails). Detail/similar rails must size to content.
  return `
    <section class="rail" data-rail="${escapeAttr(row)}">
      <div class="rail-head">
        <h2 class="rail-title">${escapeHtml(title)}</h2>
      </div>
      <div class="rail-track movie-rail-track rail-track-fit">
        ${cardsHtml}
        ${moreHref ? renderMoreCard(moreHref, row) : ""}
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
