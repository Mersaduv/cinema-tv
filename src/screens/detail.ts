import { apiGet } from "../lib/api";
import { categoryMoreHref } from "../lib/categoryHref";
import { focusElement, focusFirst, invalidateFocusCache } from "../lib/focus";
import { RAIL_ITEM_LIMIT } from "../lib/homeRails";
import { cssUrl, mediaUrl } from "../lib/mediaUrl";
import {
  fetchMoviePlayback,
  fetchSeriesEpisodePlayback,
  openPlayerScreen,
  sourceFromDirectUrl,
} from "../player";
import { navigate } from "../lib/router";
import { renderPosterCard, renderRail, type CatalogCard } from "../ui/cards";
import { icons } from "../ui/icons";

type Genre = { id?: number | string; name?: string } | string;

type DetailPayload = {
  movie?: Record<string, unknown>;
  series?: Record<string, unknown>;
  [key: string]: unknown;
};

type Season = {
  season_number?: number;
  name?: string;
  title?: string;
  episodes?: Array<{
    id?: number | string;
    episode_number?: number;
    title?: string;
    name?: string;
    synopsis?: string;
    still_url?: string | null;
    hls_url?: string | null;
    video_url?: string | null;
  }>;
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

  const parts: string[] = [];
  const hasFa = Boolean(
    item.has_dubbed_audio || item.has_dubbed || details.has_dubbed_audio,
  );
  const hasEn = Boolean(item.has_original_audio ?? true);
  if (hasEn) parts.push("انگلیسی");
  if (hasFa) parts.push("فارسی");
  return parts.join(" • ") || "—";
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

function openOverlay(host: HTMLElement, title: string, bodyHtml: string): void {
  const existing = host.querySelector(".detail-overlay");
  existing?.remove();

  const overlay = document.createElement("div");
  overlay.className = "detail-overlay modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card detail-sheet" role="dialog" aria-modal="true">
      <div class="modal-header">
        <strong>${esc(title)}</strong>
      </div>
      <div class="modal-body detail-sheet-body">${bodyHtml}</div>
      <div class="modal-actions">
        <button type="button" class="btn" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="close-detail-sheet">بستن</button>
      </div>
    </div>
  `;
  host.appendChild(overlay);
  invalidateFocusCache();
  focusFirst(overlay);

  overlay.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>("[data-action]")?.getAttribute("data-action");
    if (action === "close-detail-sheet" || target === overlay) {
      overlay.remove();
      invalidateFocusCache();
      const play = document.querySelector<HTMLElement>('[data-detail-action="play"]');
      if (play) focusElement(play);
      else focusFirst(document);
    }
  });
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

function renderInfoMetaItem(label: string, value: string): string {
  return `
    <div class="detail-info-meta-item">
      <div class="detail-info-meta-label">${esc(label)}</div>
      <div class="detail-info-meta-value">${esc(value || "—")}</div>
    </div>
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
  const age = str(item.age_rating, item.content_rating, details.age_rating);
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
    rating ? `<span class="detail-meta-item">IMDb ${rating}</span>` : "",
    `<span class="detail-meta-item">${kindLabel}</span>`,
    year ? `<span class="detail-meta-item">${year}</span>` : "",
    duration ? `<span class="detail-meta-item">${duration}</span>` : "",
    age ? `<span class="detail-meta-item">${esc(age)}</span>` : "",
  ]
    .filter(Boolean)
    .join('<span class="detail-meta-dot">·</span>');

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

  return `
    <div
      class="page detail-page movie-section"
      data-detail-kind="${kind}"
      data-detail-slug="${esc(slug)}"
      data-detail-title="${esc(title)}"
      data-detail-trailer="${esc(trailer)}"
      data-detail-seasons='${seasonsJson}'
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

          <button
            type="button"
            class="detail-chevron"
            data-tv-focusable
            data-tv-zone="detail"
            data-tv-row="detail-chevron"
            data-detail-action="scroll-similar"
            title="مشابه"
          >${icons.chevronDown}</button>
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
            ${renderInfoMetaItem("مبدأ", origin || "—")}
            ${renderInfoMetaItem("زبان‌های صوتی", audio)}
            ${renderInfoMetaItem("دسته‌بندی", genres || "—")}
            ${renderInfoMetaItem("تاریخ انتشار", year || "—")}
            ${renderInfoMetaItem("مدت زمان", duration || "—")}
            ${renderInfoMetaItem("رده سنی", age || "—")}
          </section>
        </div>
      </div>
    </div>
  `;
}

function setDetailView(page: HTMLElement, view: "main" | "info"): void {
  page.setAttribute("data-detail-view", view);
  const main = page.querySelector<HTMLElement>('[data-detail-panel="main"]');
  const info = page.querySelector<HTMLElement>('[data-detail-panel="info"]');
  if (main) main.hidden = view !== "main";
  if (info) info.hidden = view !== "info";
  invalidateFocusCache();
  if (view === "info") {
    const firstCast = info?.querySelector<HTMLElement>(".cast-card[data-tv-focusable]");
    const back = info?.querySelector<HTMLElement>('[data-detail-action="info-back"]');
    if (firstCast) focusElement(firstCast);
    else if (back) focusElement(back);
    else focusFirst(page);
    return;
  }
  const play = main?.querySelector<HTMLElement>('[data-detail-action="play"]');
  if (play) focusElement(play);
  else focusFirst(page);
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

  page.querySelectorAll<HTMLElement>("[data-detail-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const action = btn.getAttribute("data-detail-action");
      if (action === "back") {
        navigate(kind === "movie" ? "movies" : "series");
        return;
      }
      if (action === "info-back") {
        setDetailView(page, "main");
        return;
      }
      if (action === "scroll-similar") {
        const target = root.querySelector<HTMLElement>("#detail-similar");
        target?.scrollIntoView({ behavior: "auto", block: "start" });
        const firstCard = target?.querySelector<HTMLElement>("[data-tv-focusable]");
        if (firstCard) focusElement(firstCard);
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
        void launchPlayer(modalHost, sourceFromDirectUrl(`تریلر — ${title}`, trailer, "trailer")).catch(
          (error) => toast(error instanceof Error ? error.message : "خطای پخش"),
        );
        return;
      }
      if (action === "info") {
        setDetailView(page, "info");
        return;
      }
      if (action === "comments") {
        openOverlay(
          modalHost,
          "دیدگاه‌ها",
          `<p class="muted">بخش دیدگاه‌ها به‌زودی در نسخه TV فعال می‌شود. فعلاً می‌توانید از سایت اصلی نظر بگذارید.</p>`,
        );
        return;
      }
      if (action === "seasons") {
        if (!seasons.length) {
          toast("فصلی ثبت نشده");
          return;
        }
        const body = seasons
          .map((season, index) => {
            const sn = season.season_number ?? index + 1;
            const eps = season.episodes || [];
            const epHtml = eps
              .map((ep) => {
                const en = ep.episode_number ?? "";
                const et = str(ep.title, ep.name, `قسمت ${en}`);
                const playable = Boolean(ep.hls_url || ep.video_url) || Number(en) > 0;
                return `
                  <button
                    type="button"
                    class="detail-episode"
                    data-tv-focusable
                    data-tv-zone="modal"
                    data-tv-row="episodes-s${sn}"
                    data-ep-src="${esc(str(ep.video_url, ep.hls_url))}"
                    data-ep-season="${esc(String(sn))}"
                    data-ep-number="${esc(String(en || ""))}"
                    data-ep-title="${esc(`${title} — ${et}`)}"
                    ${playable ? "" : "disabled"}
                  >
                    <span class="detail-episode-num">${toFa(String(en))}</span>
                    <span class="detail-episode-title">${esc(et)}</span>
                  </button>
                `;
              })
              .join("");
            return `
              <section class="detail-season-block">
                <h3>${esc(str(season.name, season.title, `فصل ${sn}`))}</h3>
                <div class="detail-episode-list">${epHtml || `<p class="muted">قسمتی نیست</p>`}</div>
              </section>
            `;
          })
          .join("");
        openOverlay(modalHost, "فصل‌ها و قسمت‌ها", body);
        modalHost.querySelectorAll<HTMLElement>("[data-ep-src]").forEach((epBtn) => {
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
      }
    });
  });
}
