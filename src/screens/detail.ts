import { apiGet } from "../lib/api";
import { categoryMoreHref } from "../lib/categoryHref";
import { focusElement, focusFirst, invalidateFocusCache } from "../lib/focus";
import { RAIL_ITEM_LIMIT } from "../lib/homeRails";
import { cssUrl, mediaUrl } from "../lib/mediaUrl";
import {
  fetchMoviePlayback,
  fetchSeriesEpisodePlayback,
  openPlayerScreen,
  openYoutubeTrailer,
  sourceFromDirectUrl,
} from "../player";
import { navigate } from "../lib/router";
import { extractYoutubeVideoId, isDirectVideoTrailer } from "../lib/youtube";
import { renderPosterCard, renderRail, type CatalogCard } from "../ui/cards";
import { icons } from "../ui/icons";

type Genre = { id?: number | string; name?: string } | string;

type DetailPayload = {
  movie?: Record<string, unknown>;
  series?: Record<string, unknown>;
  [key: string]: unknown;
};

type Episode = {
  id?: number | string;
  episode_number?: number;
  title?: string;
  name?: string;
  synopsis?: string;
  still_url?: string | null;
  still_image?: { original?: string | null; src?: string | null } | null;
  duration_minutes?: number | null;
  runtime?: number | null;
  hls_url?: string | null;
  video_url?: string | null;
  has_dubbed?: boolean;
  dubbed_audio_url?: string | null;
};

type Season = {
  season_number?: number;
  name?: string;
  title?: string;
  episodes?: Episode[];
};

type CastMember = {
  name?: string;
  character?: string;
  profile_url?: string | null;
  profile_image?: { original?: string | null; src?: string | null } | null;
  order?: number;
};

function toFa(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function str(...values: unknown[]): string {
  for (const v of values) {
    if (v === undefined || v === null || v === "") continue;
    return String(v);
  }
  return "";
}

function genresLine(raw: unknown): string {
  if (!raw) return "";
  if (Array.isArray(raw)) {
    return (raw as Genre[])
      .map((g) => (typeof g === "string" ? g : g?.name || ""))
      .filter(Boolean)
      .join(" • ");
  }
  return String(raw);
}

function genreIdsLine(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  return (raw as Genre[])
    .map((g) => (typeof g === "object" && g && g.id != null ? String(g.id) : ""))
    .filter(Boolean)
    .join(",");
}

function formatDuration(seconds: unknown, runtimeMinutes: unknown): string {
  const sec =
    typeof seconds === "number" && seconds > 0
      ? seconds
      : typeof runtimeMinutes === "number" && runtimeMinutes > 0
        ? runtimeMinutes * 60
        : 0;
  if (!sec) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h <= 0) return `${toFa(String(m))} دقیقه`;
  return `${toFa(String(h))}h ${toFa(String(m))} دقیقه`;
}

function countriesLine(raw: unknown): string {
  if (!raw) return "";
  if (Array.isArray(raw)) {
    return raw
      .map((c) => {
        if (typeof c === "string") return c;
        const row = asRecord(c);
        return str(row.name, row.label, row.code);
      })
      .filter(Boolean)
      .join(" • ");
  }
  return String(raw);
}

function audioLanguagesLine(item: Record<string, unknown>, details: Record<string, unknown>): string {
  const tracks = Array.isArray(item.audio_tracks) ? item.audio_tracks : [];
  const fromTracks = tracks
    .map((t) => {
      const row = asRecord(t);
      const lang = str(row.language, row.label, row.name).toLowerCase();
      if (lang === "fa" || lang.includes("persian") || lang.includes("farsi")) return "فارسی";
      if (lang === "en" || lang.includes("english")) return "انگلیسی";
      return str(row.label, row.name, row.language);
    })
    .filter(Boolean);
  if (fromTracks.length) return [...new Set(fromTracks)].join(" • ");

  const explicit = str(item.audio_languages, details.audio_languages);
  if (explicit) return explicit;

  const parts: string[] = [];
  const hasFa = Boolean(
    item.has_dubbed_audio || item.has_dubbed || details.has_dubbed_audio,
  );
  // Only show English when the API explicitly says original audio exists.
  const hasEn = item.has_original_audio === true || details.has_original_audio === true;
  if (hasFa) parts.push("فارسی");
  if (hasEn) parts.push("انگلیسی");
  return parts.join(" • ");
}

/** Viewer display: age number with "+" (e.g. "13+"). */
function formatAgeRatingLabel(value: string): string {
  const raw = value.trim();
  if (!raw || raw === "—") return "";
  const match = raw.match(/(\d{1,2})\s*\+?/);
  if (match) return `${match[1]}+`;
  return raw;
}

function unwrapDetail(
  kind: "movie" | "series",
  data: DetailPayload | undefined,
): Record<string, unknown> {
  if (!data) return {};
  if (kind === "movie" && data.movie) return asRecord(data.movie);
  if (kind === "series" && data.series) return asRecord(data.series);
  return asRecord(data);
}

function relatedItems(payload: unknown, kind: "movie" | "series"): CatalogCard[] {
  const root = asRecord(payload);
  const nested = asRecord(root.data);
  const list =
    (Array.isArray(root.movies) && root.movies) ||
    (Array.isArray(root.series) && root.series) ||
    (Array.isArray(root.items) && root.items) ||
    (Array.isArray(nested.movies) && nested.movies) ||
    (Array.isArray(nested.series) && nested.series) ||
    (Array.isArray(nested.items) && nested.items) ||
    [];
  return (list as CatalogCard[]).map((item) => ({
    ...item,
    kind: item.kind || kind,
    content_type: item.content_type || kind,
  }));
}

function normalizeCast(raw: unknown): CastMember[] {
  if (!Array.isArray(raw)) return [];
  return (raw as CastMember[])
    .map((row) => ({
      name: str(row.name),
      character: str(row.character),
      profile_url: row.profile_url,
      profile_image: row.profile_image,
      order: typeof row.order === "number" ? row.order : undefined,
    }))
    .filter((row) => row.name)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

function castProfileUrl(member: CastMember): string {
  return mediaUrl(
    member.profile_image?.original ||
      member.profile_image?.src ||
      member.profile_url ||
      "",
  );
}

function actionBtn(
  action: string,
  label: string,
  icon: string,
  options?: {
    primary?: boolean;
    autofocus?: boolean;
    extraClass?: string;
    row?: string;
  },
): string {
  const cls = [
    "detail-action",
    options?.primary ? "is-primary" : "",
    options?.extraClass || "",
  ]
    .filter(Boolean)
    .join(" ");
  const row = options?.row || `detail-action-${action}`;
  return `
    <button
      type="button"
      class="${cls}"
      data-tv-focusable
      data-tv-zone="detail"
      data-tv-row="${row}"
      ${options?.autofocus ? 'data-tv-autofocus="1"' : ""}
      data-detail-action="${action}"
    >
      <span class="detail-action-icon">${icon}</span>
      <span class="detail-action-label">${label}</span>
    </button>
  `;
}

function toFaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function formatRelativeTimeFa(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "نامشخص";
  const diffMs = Date.now() - date.getTime();
  const diffMinutes = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  if (diffMinutes < 1) return "همین الان";
  if (diffMinutes < 60) return `${toFaDigits(diffMinutes)} دقیقه پیش`;
  if (diffHours < 24) return `${toFaDigits(diffHours)} ساعت پیش`;
  if (diffDays < 30) return `${toFaDigits(diffDays)} روز پیش`;
  return date.toLocaleDateString("fa-IR");
}

type ReviewItem = {
  id: number;
  body: string;
  rating: number;
  created_at: string;
  userName: string;
};

function extractReviews(payload: unknown): ReviewItem[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const list = Array.isArray(root.reviews)
    ? root.reviews
    : Array.isArray((root.data as Record<string, unknown> | undefined)?.reviews)
      ? ((root.data as Record<string, unknown>).reviews as unknown[])
      : [];
  return list
    .map((row) => {
      const item = (row || {}) as Record<string, unknown>;
      const user = (item.user || item.viewer || {}) as Record<string, unknown>;
      const body = String(item.body || "").trim();
      if (!body) return null;
      return {
        id: Number(item.id) || 0,
        body,
        rating: Number(item.rating) || 0,
        created_at: String(item.created_at || ""),
        userName: String(user.name || "کاربر").trim() || "کاربر",
      };
    })
    .filter((item): item is ReviewItem => Boolean(item));
}

function renderCommentsListHtml(reviews: ReviewItem[]): string {
  if (!reviews.length) {
    return `<div class="tv-comments-empty">هنوز دیدگاهی ثبت نشده است.</div>`;
  }
  return reviews
    .map((review) => {
      const initial = esc(review.userName.slice(0, 1) || "؟");
      return `
        <article class="tv-comment-card" role="listitem">
          <div class="tv-comment-head">
            <div class="tv-comment-user">
              <div class="tv-comment-avatar" aria-hidden="true">${initial}</div>
              <div class="tv-comment-user-meta">
                <div class="tv-comment-name">${esc(review.userName)}</div>
                <div class="tv-comment-time">${esc(formatRelativeTimeFa(review.created_at))}</div>
              </div>
            </div>
            ${
              review.rating > 0
                ? `<div class="tv-comment-rating" aria-label="امتیاز ${toFaDigits(review.rating)} از ۱۰"><span>${toFaDigits(review.rating)}</span><small>/۱۰</small></div>`
                : ""
            }
          </div>
          <p class="tv-comment-body">${esc(review.body)}</p>
          <div class="tv-comment-actions" aria-hidden="true">
            <span class="tv-comment-chip">${icons.like}<span>${toFaDigits(0)}</span></span>
            <span class="tv-comment-chip">${icons.dislike}<span>${toFaDigits(0)}</span></span>
          </div>
        </article>`;
    })
    .join("");
}

async function launchPlayer(
  host: HTMLElement,
  source: Parameters<typeof openPlayerScreen>[0]["source"],
): Promise<void> {
  // Close any detail sheet first so player owns focus/remote.
  host.querySelector(".detail-overlay")?.remove();
  await openPlayerScreen({
    host,
    source,
    onClose: () => {
      invalidateFocusCache();
      const play = document.querySelector<HTMLElement>('[data-detail-action="play"]');
      if (play) focusElement(play);
      else focusFirst(document);
    },
  });
}

function renderCastCard(member: CastMember, index: number): string {
  const photo = castProfileUrl(member);
  const row = `cast-${Math.floor(index / 8)}`;
  const character = member.character ? `'${member.character}'` : "";
  return `
    <button
      type="button"
      class="cast-card"
      tabindex="0"
      data-tv-focusable
      data-tv-zone="detail"
      data-tv-row="${row}"
      ${index === 0 ? 'data-tv-autofocus="1"' : ""}
      title="${esc(member.name || "")}"
    >
      <div class="cast-photo" style="${photo ? `background-image:url('${cssUrl(photo)}')` : ""}"></div>
      <div class="cast-name">${esc(member.name || "")}</div>
      ${character ? `<div class="cast-role">${esc(character)}</div>` : `<div class="cast-role">&nbsp;</div>`}
    </button>
  `;
}

function renderInfoMetaItem(label: string, value: string, index: number): string {
  const cleaned = (value || "").trim();
  if (!cleaned || cleaned === "—") return "";
  return `
    <button
      type="button"
      class="detail-info-meta-item"
      data-tv-focusable
      data-tv-zone="detail"
      data-tv-row="info-meta-${Math.floor(index / 3)}"
      tabindex="0"
    >
      <div class="detail-info-meta-label">${esc(label)}</div>
      <div class="detail-info-meta-value">${esc(cleaned)}</div>
    </button>
  `;
}

export async function renderDetailScreen(
  kind: "movie" | "series",
  slug: string,
): Promise<string> {
  const path =
    kind === "movie"
      ? `/movies/${encodeURIComponent(slug)}`
      : `/series/${encodeURIComponent(slug)}`;
  const relatedPath =
    kind === "movie"
      ? `/movies/${encodeURIComponent(slug)}/related?limit=${RAIL_ITEM_LIMIT}`
      : `/series/${encodeURIComponent(slug)}/related?limit=${RAIL_ITEM_LIMIT}`;

  const [result, relatedResult] = await Promise.all([
    apiGet<DetailPayload>(path),
    apiGet<DetailPayload>(relatedPath),
  ]);

  if (!result.ok || !result.data) {
    return `<div class="state-box"><h1>جزئیات</h1><p class="error">${result.message || "خطا"}</p>
      <button type="button" class="btn" data-tv-focusable data-tv-zone="detail" data-nav="#/home">بازگشت</button></div>`;
  }

  const item = unwrapDetail(kind, result.data);
  const details = asRecord(item.details);
  const title = str(item.title, item.name, slug);
  const originalTitle = str(item.original_title);
  const overview = str(item.synopsis, item.overview, item.description);
  const poster = mediaUrl(
    item.poster_url ||
      item.poster ||
      asRecord(item.poster_image).original ||
      asRecord(item.poster_image).src ||
      "",
  );
  const backdrop = mediaUrl(
    item.backdrop_url ||
      details.backdrop_url ||
      asRecord(item.backdrop_image).original ||
      asRecord(item.backdrop_image).src ||
      asRecord(details.backdrop_image).original ||
      poster,
  );
  const trailer = str(item.trailer_url, details.trailer_url);
  const ratingNum = Number(item.rating ?? details.rating ?? item.filter_rating);
  const rating = Number.isFinite(ratingNum) && ratingNum > 0 ? toFa(ratingNum.toFixed(1)) : "";
  const year = item.release_year ? toFa(String(item.release_year)) : "";
  const age = formatAgeRatingLabel(
    str(item.age_rating, item.content_rating, details.age_rating),
  );
  const duration =
    kind === "movie"
      ? formatDuration(item.duration_seconds, details.runtime_minutes)
      : item.episode_runtime_minutes
        ? `${toFa(String(item.episode_runtime_minutes))} دقیقه / قسمت`
        : item.number_of_episodes
          ? `${toFa(String(item.number_of_episodes))} قسمت`
          : "";
  const genres = genresLine(item.genres) || genresLine(details.genres);
  const gIds = genreIdsLine(item.genres) || genreIdsLine(details.genres);
  const origin =
    countriesLine(details.countries) ||
    countriesLine(item.countries) ||
    countriesLine(details.origin_country) ||
    countriesLine(item.origin_country);
  const audio = audioLanguagesLine(item, details);
  const seasonCount = Number(item.number_of_seasons || 0);
  const seasons = (Array.isArray(item.seasons) ? item.seasons : []) as Season[];
  const related = relatedItems(relatedResult.data, kind).slice(0, RAIL_ITEM_LIMIT);
  const cast = normalizeCast(item.cast);
  const similarTitle = kind === "movie" ? "فیلم‌های مشابه" : "سریال‌های مشابه";
  const kindLabel = kind === "movie" ? "فیلم" : "سریال";

  const metaBits = [
    rating
      ? `<span class="detail-meta-item detail-meta-imdb"><span class="detail-imdb-label">IMDb</span><span class="detail-imdb-score">${rating}</span></span>`
      : "",
    `<span class="detail-meta-item">${kindLabel}</span>`,
    year ? `<span class="detail-meta-item">${year}</span>` : "",
    duration ? `<span class="detail-meta-item">${duration}</span>` : "",
    age ? `<span class="detail-meta-item detail-meta-age">${esc(age)}</span>` : "",
  ]
    .filter(Boolean)
    .join('<span class="detail-meta-dot" aria-hidden="true">·</span>');

  const actions = [
    actionBtn("play", "پخش", icons.play, {
      primary: true,
      autofocus: true,
      row: "detail-action-0",
    }),
    kind === "series"
      ? actionBtn(
          "seasons",
          seasonCount > 0 ? `فصل‌ها ${toFa(String(seasonCount))}` : "فصل‌ها",
          icons.seasons,
          { row: "detail-action-1" },
        )
      : "",
    trailer
      ? actionBtn("trailer", "تریلر", icons.trailer, { row: "detail-action-2" })
      : "",
    actionBtn("info", "اطلاعات بیشتر", icons.info, { row: "detail-action-3" }),
    actionBtn("comments", "دیدگاه‌ها", icons.comments, { row: "detail-action-4" }),
  ]
    .filter(Boolean)
    .join("");

  const similarMoreHref = categoryMoreHref({
    id: kind === "movie" ? "similar-movies" : "similar-series",
    title: similarTitle,
    kind,
    sort: "popular",
    genreIds: gIds || undefined,
    catalog: kind === "movie" ? "movies" : "series",
  });

  const similarRail = renderRail(
    similarTitle,
    related.map((card) => renderPosterCard(card, kind, { row: "similar" })).join(""),
    similarMoreHref,
    "similar",
  );

  const castGrid = cast.length
    ? cast.map((member, index) => renderCastCard(member, index)).join("")
    : `<div class="empty">بازیگری ثبت نشده</div>`;

  const seasonsJson = esc(JSON.stringify(seasons));
  const seriesDubbed = item.has_dubbed === true || item.has_dubbed_audio === true ? "1" : "0";
  const seriesEpRuntime = str(
    item.episode_runtime_minutes,
    details.episode_runtime_minutes,
  );

  return `
    <div
      class="page detail-page movie-section"
      data-detail-kind="${kind}"
      data-detail-slug="${esc(slug)}"
      data-detail-title="${esc(title)}"
      data-detail-trailer="${esc(trailer)}"
      data-detail-seasons='${seasonsJson}'
      data-detail-has-dubbed="${seriesDubbed}"
      data-detail-ep-runtime="${esc(seriesEpRuntime)}"
      data-detail-view="main"
    >
      <div class="detail-main-view" data-detail-panel="main">
        <section
          class="detail-stage"
          style="${
            backdrop
              ? `background-image:linear-gradient(to left,rgba(5,7,11,.94) 8%,rgba(5,7,11,.72) 42%,rgba(5,7,11,.28) 78%,rgba(5,7,11,.1) 100%),linear-gradient(180deg,rgba(5,7,11,.2) 0%,rgba(5,7,11,.55) 58%,rgba(5,7,11,.96) 100%),url('${cssUrl(backdrop)}')`
              : ""
          }"
        >
          <button
            type="button"
            class="detail-back"
            data-tv-focusable
            data-tv-zone="detail-back"
            data-tv-row="detail-back"
            data-detail-action="back"
          >${icons.back}<span>بازگشت</span></button>

          <div class="detail-stage-inner">
            ${originalTitle ? `<p class="detail-original">${esc(originalTitle)}</p>` : ""}
            <h1 class="detail-title">${esc(title)}</h1>
            <div class="detail-meta">${metaBits}</div>
            ${genres ? `<p class="detail-genres">${esc(genres)}</p>` : ""}
            <p class="detail-synopsis">${esc(overview || "بدون خلاصه")}</p>
            <div class="detail-actions">${actions}</div>
          </div>
        </section>

        <div class="detail-similar" id="detail-similar">
          ${similarRail || `<div class="empty">مورد مشابهی یافت نشد</div>`}
        </div>
      </div>

      <div class="detail-info-view" data-detail-panel="info" hidden>
        <button
          type="button"
          class="detail-back"
          data-tv-focusable
          data-tv-zone="detail-back"
          data-tv-row="detail-back"
          data-detail-action="info-back"
        >${icons.back}<span>بازگشت</span></button>

        <div class="detail-info-inner">
          <h1 class="detail-info-title">${esc(title)}</h1>
          <p class="detail-info-synopsis">${esc(overview || "بدون خلاصه")}</p>

          <section class="detail-info-cast">
            <h2 class="detail-info-heading">بازیگران</h2>
            <div class="cast-grid">${castGrid}</div>
          </section>

          <section class="detail-info-meta" aria-label="اطلاعات تکمیلی">
            ${renderInfoMetaItem("مبدأ", origin, 0)}
            ${renderInfoMetaItem("زبان‌های صوتی", audio, 1)}
            ${renderInfoMetaItem("ژانر", genres, 2)}
            ${renderInfoMetaItem("تاریخ انتشار", year, 3)}
            ${renderInfoMetaItem("مدت زمان", duration, 4)}
            ${renderInfoMetaItem("رده سنی", age, 5)}
          </section>
        </div>
      </div>

      <div class="detail-seasons-view" data-detail-panel="seasons" hidden></div>

      <div class="detail-comments-view" data-detail-panel="comments" hidden>
        <div class="tv-comments-toolbar">
          <h1 class="tv-comments-title">دیدگاه ها | ${esc(title)}</h1>
          <button
            type="button"
            class="detail-back"
            data-tv-focusable
            data-tv-zone="detail-back"
            data-tv-row="detail-back"
            data-tv-autofocus="1"
            data-detail-action="comments-back"
          >${icons.back}<span>بازگشت</span></button>
        </div>
        <div class="tv-comments-list" data-comments-list role="list">
          <div class="tv-comments-empty muted">در حال بارگذاری دیدگاه‌ها…</div>
        </div>
      </div>
    </div>
  `;
}

function setDetailView(page: HTMLElement, view: "main" | "info" | "seasons" | "comments"): void {
  page.setAttribute("data-detail-view", view);
  const main = page.querySelector<HTMLElement>('[data-detail-panel="main"]');
  const info = page.querySelector<HTMLElement>('[data-detail-panel="info"]');
  const seasonsPanel = page.querySelector<HTMLElement>('[data-detail-panel="seasons"]');
  const commentsPanel = page.querySelector<HTMLElement>('[data-detail-panel="comments"]');
  if (main) main.hidden = view !== "main";
  if (info) info.hidden = view !== "info";
  if (seasonsPanel) seasonsPanel.hidden = view !== "seasons";
  if (commentsPanel) commentsPanel.hidden = view !== "comments";
  invalidateFocusCache();
  const tvMain = page.closest<HTMLElement>(".tv-main");
  if (tvMain) tvMain.scrollTop = 0;
  if (view === "info") {
    const firstCast = info?.querySelector<HTMLElement>(".cast-card[data-tv-focusable]");
    const firstMeta = info?.querySelector<HTMLElement>(
      ".detail-info-meta-item[data-tv-focusable]",
    );
    const back = info?.querySelector<HTMLElement>('[data-detail-action="info-back"]');
    // Prefer cast, else meta cards — back stays as Up escape hatch.
    if (firstCast) focusElement(firstCast);
    else if (firstMeta) focusElement(firstMeta);
    else if (back) focusElement(back);
    else focusFirst(page);
    return;
  }
  if (view === "seasons") {
    const firstEp = seasonsPanel?.querySelector<HTMLElement>(
      ".seasons-ep-card[data-tv-focusable]:not([disabled])",
    );
    const firstTab = seasonsPanel?.querySelector<HTMLElement>(
      ".seasons-tab.is-active[data-tv-focusable], .seasons-tab[data-tv-focusable]",
    );
    // Land on first episode so remote OK plays immediately; tabs stay one Up away.
    if (firstEp) focusElement(firstEp);
    else if (firstTab) focusElement(firstTab);
    else focusFirst(page);
    return;
  }
  if (view === "comments") {
    const back = commentsPanel?.querySelector<HTMLElement>('[data-detail-action="comments-back"]');
    if (back) focusElement(back);
    else focusFirst(page);
    return;
  }
  const play = main?.querySelector<HTMLElement>('[data-detail-action="play"]');
  if (play) focusElement(play);
  else focusFirst(page);
}

function episodeDurationLabel(
  ep: Episode,
  fallbackMinutes: string,
): string {
  const mins =
    typeof ep.duration_minutes === "number" && ep.duration_minutes > 0
      ? ep.duration_minutes
      : typeof ep.runtime === "number" && ep.runtime > 0
        ? ep.runtime
        : Number(fallbackMinutes) || 0;
  if (!mins) return "";
  return `${toFa(String(mins))} دقیقه`;
}

function episodeHasDub(ep: Episode, seriesDubbed: boolean): boolean {
  if (ep.has_dubbed === true) return true;
  if (ep.dubbed_audio_url) return true;
  return seriesDubbed;
}

function renderEpisodeCard(
  ep: Episode,
  index: number,
  opts: {
    seriesTitle: string;
    seriesDubbed: boolean;
    fallbackRuntime: string;
  },
): string {
  const en = ep.episode_number ?? index + 1;
  const et = str(ep.title, ep.name, `قسمت ${en}`);
  const still = cssUrl(
    ep.still_url || ep.still_image?.original || ep.still_image?.src || "",
  );
  const duration = episodeDurationLabel(ep, opts.fallbackRuntime);
  const dubbed = episodeHasDub(ep, opts.seriesDubbed);
  const playable = Boolean(ep.hls_url || ep.video_url) || Number(en) > 0;
  const row = `seasons-ep-${Math.floor(index / 4)}`;
  return `
    <button
      type="button"
      class="seasons-ep-card"
      data-tv-focusable
      data-tv-zone="rails"
      data-tv-row="${row}"
      ${index === 0 ? 'data-tv-autofocus="1"' : ""}
      data-ep-src="${esc(str(ep.video_url, ep.hls_url))}"
      data-ep-season=""
      data-ep-number="${esc(String(en))}"
      data-ep-title="${esc(`${opts.seriesTitle} — ${et}`)}"
      ${playable ? "" : "disabled"}
    >
      <div class="seasons-ep-thumb"${still ? ` style="background-image:url('${still}')"` : ""}>
        ${dubbed ? `<span class="seasons-ep-badge seasons-ep-badge-dub">دوبله</span>` : ""}
        ${duration ? `<span class="seasons-ep-badge seasons-ep-badge-dur">${esc(duration)}</span>` : ""}
      </div>
      <div class="seasons-ep-meta">
        <span class="seasons-ep-label">قسمت ${toFa(String(en))} - ${esc(et)}</span>
      </div>
    </button>
  `;
}

function renderSeasonsPanelHtml(
  title: string,
  seasons: Season[],
  activeIndex: number,
  opts: { seriesDubbed: boolean; fallbackRuntime: string },
): string {
  const safeIndex = Math.max(0, Math.min(activeIndex, seasons.length - 1));
  const active = seasons[safeIndex];
  const sn = active?.season_number ?? safeIndex + 1;
  const eps = active?.episodes || [];
  const tabs = seasons
    .map((season, index) => {
      const num = season.season_number ?? index + 1;
      return `
        <button
          type="button"
          class="seasons-tab${index === safeIndex ? " is-active" : ""}"
          data-tv-focusable
          data-tv-zone="detail"
          data-tv-row="season-tabs"
          data-season-index="${index}"
        >فصل ${toFa(String(num))}</button>
      `;
    })
    .join("");

  const grid =
    eps
      .map((ep, index) => {
        const card = renderEpisodeCard(ep, index, {
          seriesTitle: title,
          seriesDubbed: opts.seriesDubbed,
          fallbackRuntime: opts.fallbackRuntime,
        });
        return card.replace(
          'data-ep-season=""',
          `data-ep-season="${esc(String(sn))}"`,
        );
      })
      .join("") || `<div class="empty seasons-empty">قسمتی برای این فصل نیست</div>`;

  return `
    <button
      type="button"
      class="detail-back"
      data-tv-focusable
      data-tv-zone="detail-back"
      data-tv-row="detail-back"
      data-detail-action="seasons-back"
    >${icons.back}<span>بازگشت</span></button>

    <div class="catalog-pager seasons-pager" aria-label="صفحه‌بندی قسمت‌ها">
      <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="seasons-pager" data-seasons-scroll="up" title="بالا">${icons.chevronUp}</button>
      <button type="button" class="catalog-pager-btn" data-tv-focusable data-tv-zone="chrome" data-tv-row="seasons-pager" data-seasons-scroll="down" title="پایین">${icons.pageDown}</button>
    </div>

    <div class="seasons-inner">
      <h1 class="seasons-title">${esc(title)}</h1>
      <div class="seasons-tabs" role="tablist">${tabs}</div>
      <div class="seasons-ep-grid" data-seasons-grid>${grid}</div>
    </div>
  `;
}

export function bindDetailScreen(root: HTMLElement): void {
  const page = root.querySelector<HTMLElement>(".detail-page");
  if (!page) return;
  const modalHost = root.querySelector<HTMLElement>("#modal-root") || root;
  const kind = (page.getAttribute("data-detail-kind") || "movie") as "movie" | "series";
  const slug = page.getAttribute("data-detail-slug") || "";
  const title = page.getAttribute("data-detail-title") || "";
  const trailer = page.getAttribute("data-detail-trailer") || "";
  let seasons: Season[] = [];
  try {
    seasons = JSON.parse(page.getAttribute("data-detail-seasons") || "[]") as Season[];
  } catch {
    seasons = [];
  }

  const toast = (message: string) => {
    let el = root.querySelector<HTMLElement>(".detail-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "detail-toast";
      root.appendChild(el);
    }
    el.textContent = message;
    el.classList.add("is-visible");
    window.setTimeout(() => el?.classList.remove("is-visible"), 2200);
  };

  const seriesDubbed = page.getAttribute("data-detail-has-dubbed") === "1";
  const fallbackRuntime = page.getAttribute("data-detail-ep-runtime") || "";
  let activeSeasonIndex = 0;

  const bindSeasonsInteractions = (panel: HTMLElement) => {
    panel.querySelectorAll<HTMLElement>("[data-detail-action='seasons-back']").forEach((btn) => {
      btn.addEventListener("click", () => setDetailView(page, "main"));
    });

    panel.querySelectorAll<HTMLElement>(".seasons-tab[data-season-index]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const next = Number(tab.getAttribute("data-season-index") || "0");
        if (!Number.isFinite(next) || next === activeSeasonIndex) {
          focusElement(tab);
          return;
        }
        openSeasonsView(next, true);
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-seasons-scroll]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const grid = panel.querySelector<HTMLElement>("[data-seasons-grid]");
        const scroller = page.closest<HTMLElement>(".tv-main");
        if (!scroller) return;
        const amount = Math.max(280, Math.floor(scroller.clientHeight * 0.7));
        const dir = btn.getAttribute("data-seasons-scroll") === "up" ? -1 : 1;
        scroller.scrollBy({ top: dir * amount, behavior: "auto" });
        // Prefer focusing a visible episode after page scroll.
        if (grid) {
          const cards = Array.from(
            grid.querySelectorAll<HTMLElement>(".seasons-ep-card[data-tv-focusable]"),
          );
          const mainRect = scroller.getBoundingClientRect();
          const visible = cards.find((card) => {
            const r = card.getBoundingClientRect();
            return r.top >= mainRect.top + 40 && r.bottom <= mainRect.bottom - 40;
          });
          if (visible) focusElement(visible);
        }
      });
    });

    panel.querySelectorAll<HTMLElement>("[data-ep-number]").forEach((epBtn) => {
      epBtn.addEventListener("click", () => {
        void (async () => {
          const src = epBtn.getAttribute("data-ep-src") || "";
          const epTitle = epBtn.getAttribute("data-ep-title") || title;
          const seasonNum = Number(epBtn.getAttribute("data-ep-season") || "1");
          const episodeNum = Number(epBtn.getAttribute("data-ep-number") || "0");
          try {
            if (episodeNum > 0) {
              const source = await fetchSeriesEpisodePlayback(
                slug,
                epTitle,
                seasonNum,
                episodeNum,
              );
              if (source.hlsUrl || source.progressiveUrl) {
                await launchPlayer(modalHost, source);
                return;
              }
            }
            if (!src) {
              toast("این قسمت قابل پخش نیست");
              return;
            }
            await launchPlayer(modalHost, sourceFromDirectUrl(epTitle, src, "series"));
          } catch (error) {
            toast(error instanceof Error ? error.message : "خطای پخش");
          }
        })();
      });
    });
  };

  const openSeasonsView = (seasonIndex = 0, focusTab = false) => {
    const panel = page.querySelector<HTMLElement>('[data-detail-panel="seasons"]');
    if (!panel || !seasons.length) return;
    activeSeasonIndex = Math.max(0, Math.min(seasonIndex, seasons.length - 1));
    panel.innerHTML = renderSeasonsPanelHtml(title, seasons, activeSeasonIndex, {
      seriesDubbed,
      fallbackRuntime,
    });
    bindSeasonsInteractions(panel);
    setDetailView(page, "seasons");
    if (focusTab) {
      const tab = panel.querySelector<HTMLElement>(
        `.seasons-tab[data-season-index="${activeSeasonIndex}"]`,
      );
      if (tab) focusElement(tab);
    }
  };

  page.querySelectorAll<HTMLElement>("[data-detail-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.getAttribute("data-detail-action");
      if (action === "back") {
        navigate(kind === "movie" ? "movies" : "series");
        return;
      }
      if (action === "info-back" || action === "seasons-back" || action === "comments-back") {
        setDetailView(page, "main");
        return;
      }
      if (action === "play") {
        void (async () => {
          if (kind === "movie") {
            try {
              const source = await fetchMoviePlayback(slug, title);
              if (!source.hlsUrl && !source.progressiveUrl) {
                toast("منبع پخش در دسترس نیست");
                return;
              }
              await launchPlayer(modalHost, source);
            } catch (error) {
              toast(error instanceof Error ? error.message : "خطای پخش");
            }
            return;
          }
          page.querySelector<HTMLElement>('[data-detail-action="seasons"]')?.click();
        })();
        return;
      }
      if (action === "trailer") {
        if (!trailer) {
          toast("تریلر موجود نیست");
          return;
        }
        const ytId = extractYoutubeVideoId(trailer);
        if (ytId) {
          openYoutubeTrailer({
            host: modalHost,
            title: `تریلر — ${title}`,
            videoId: ytId,
          });
          return;
        }
        if (!isDirectVideoTrailer(trailer)) {
          toast("این تریلر قابل پخش نیست");
          return;
        }
        void launchPlayer(
          modalHost,
          sourceFromDirectUrl(`تریلر — ${title}`, trailer, "trailer"),
        ).catch((error) => toast(error instanceof Error ? error.message : "خطای پخش"));
        return;
      }
      if (action === "info") {
        setDetailView(page, "info");
        return;
      }
      if (action === "comments") {
        const listHost = page.querySelector<HTMLElement>("[data-comments-list]");
        setDetailView(page, "comments");
        if (listHost) {
          listHost.innerHTML = `<div class="tv-comments-empty muted">در حال بارگذاری دیدگاه‌ها…</div>`;
          void (async () => {
            const path =
              kind === "series"
                ? `/series/${encodeURIComponent(slug)}/reviews?page=1&sort=newest`
                : `/movies/${encodeURIComponent(slug)}/reviews?page=1&sort=newest`;
            const result = await apiGet(path);
            if (!listHost.isConnected) return;
            if (!result.ok) {
              listHost.innerHTML = `<div class="tv-comments-empty error">${esc(result.message || "خطا در دریافت دیدگاه‌ها")}</div>`;
              return;
            }
            listHost.innerHTML = renderCommentsListHtml(extractReviews(result.data));
            invalidateFocusCache();
          })();
        }
        return;
      }
      if (action === "seasons") {
        if (!seasons.length) {
          toast("فصلی ثبت نشده");
          return;
        }
        openSeasonsView(0, false);
      }
    });
  });
}
